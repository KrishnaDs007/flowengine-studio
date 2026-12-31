import { randomUUID } from 'node:crypto';
import type { Queue } from 'bullmq';
import type { Pool } from 'pg';

export const draftTestQueueName = 'flowengine-draft-tests';
export const draftTestJobName = 'draft-test';

type DraftTestQueue = Queue<{ runId: string }>;

function draftTestJobId(runId: string): string {
  return `draft-test-${runId}`;
}

function enqueueDraftTest(queue: Pick<DraftTestQueue, 'add'>, runId: string) {
  return queue.add(
    draftTestJobName,
    { runId },
    {
      jobId: draftTestJobId(runId),
      attempts: 3,
      backoff: { type: 'exponential', delay: 1_000 },
    },
  );
}

export async function relayDraftTestBatch(
  database: Pick<Pool, 'query'>,
  queue: Pick<DraftTestQueue, 'add'>,
) {
  const token = randomUUID();
  const { rows } = await database.query<{ runId: string }>(
    `WITH pending AS (
       SELECT dispatch.run_id
       FROM workflow_draft_test_dispatches AS dispatch
       JOIN workflow_draft_test_runs AS run ON run.id = dispatch.run_id
       WHERE dispatch.dispatched_at IS NULL AND run.status = 'admitted'
         AND (dispatch.lease_until IS NULL OR dispatch.lease_until <= statement_timestamp())
       ORDER BY dispatch.created_at, dispatch.run_id
       LIMIT 25
       FOR UPDATE OF dispatch SKIP LOCKED
     )
     UPDATE workflow_draft_test_dispatches AS dispatch
     SET lease_token = $1, lease_until = statement_timestamp() + interval '30 seconds'
     FROM pending WHERE dispatch.run_id = pending.run_id
     RETURNING dispatch.run_id AS "runId"`,
    [token],
  );

  const outcomes = await Promise.allSettled(
    rows.map(async ({ runId }) => {
      await enqueueDraftTest(queue, runId);
      const { rowCount } = await database.query(
        `UPDATE workflow_draft_test_dispatches
         SET dispatched_at = clock_timestamp(), lease_token = NULL, lease_until = NULL
         WHERE run_id = $1 AND lease_token = $2 AND dispatched_at IS NULL`,
        [runId, token],
      );
      return rowCount === 1;
    }),
  );
  return {
    dispatched: outcomes.filter(
      (outcome) => outcome.status === 'fulfilled' && outcome.value,
    ).length,
    failed: outcomes.filter((outcome) => outcome.status === 'rejected').length,
  };
}

export async function recoverDraftTestBatch(
  database: Pick<Pool, 'query'>,
  queue: Pick<DraftTestQueue, 'add' | 'getJob'>,
) {
  // Reserve checks before reaching Redis so relays do not hold database locks across I/O.
  const { rows } = await database.query<{ runId: string }>(
    `WITH due AS (
       SELECT dispatch.run_id
       FROM workflow_draft_test_dispatches AS dispatch
       JOIN workflow_draft_test_runs AS run ON run.id = dispatch.run_id
       WHERE dispatch.dispatched_at IS NOT NULL AND run.status = 'admitted'
         AND COALESCE(dispatch.recovery_checked_at, dispatch.dispatched_at)
             <= statement_timestamp() - interval '60 seconds'
       ORDER BY COALESCE(dispatch.recovery_checked_at, dispatch.dispatched_at), dispatch.run_id
       LIMIT 25
       FOR UPDATE OF dispatch SKIP LOCKED
     )
     UPDATE workflow_draft_test_dispatches AS dispatch
     SET recovery_checked_at = statement_timestamp()
     FROM due WHERE dispatch.run_id = due.run_id
     RETURNING dispatch.run_id AS "runId"`,
  );
  const outcomes = await Promise.allSettled(
    rows.map(async ({ runId }) => {
      if (await queue.getJob(draftTestJobId(runId))) {
        return false;
      }
      await enqueueDraftTest(queue, runId);
      return true;
    }),
  );
  return {
    recovered: outcomes.filter(
      (outcome) => outcome.status === 'fulfilled' && outcome.value,
    ).length,
    failed: outcomes.filter((outcome) => outcome.status === 'rejected').length,
  };
}
