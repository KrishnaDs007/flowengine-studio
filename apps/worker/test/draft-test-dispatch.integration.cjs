const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { test } = require('node:test');
const { Queue, QueueEvents, Worker } = require('bullmq');
const { Pool } = require('pg');
const {
  draftTestJobName,
  draftTestQueueName,
  recoverDraftTestBatch,
  relayDraftTestBatch,
} = require('../dist/draft-test-dispatch.js');
const { getRedisConnection } = require('../dist/queue.js');
const { consumeDraftTestJob } = require('../dist/draft-test-consumer.js');

test('relays and consumes draft tests while deduplicating unacknowledged deliveries', async () => {
  const database = new Pool({ connectionString: process.env.DATABASE_URL });
  const queueOptions = {
    connection: {
      ...getRedisConnection(),
      connectTimeout: 5_000,
      retryStrategy: () => null,
    },
    prefix: `relay-test-${randomUUID()}`,
  };
  const queue = new Queue(draftTestQueueName, queueOptions);
  queue.on('error', () => {});
  let fixture;
  let worker;
  let events;
  try {
    await queue.waitUntilReady();
    const { rows } = await database.query(
      `WITH actor AS (INSERT INTO users DEFAULT VALUES RETURNING id),
       org AS (INSERT INTO organizations (name) VALUES ('Relay fixture') RETURNING id),
       ws AS (
         INSERT INTO workspaces (organization_id, name)
         SELECT id, 'Relay workspace' FROM org RETURNING id, organization_id
       ), workflow AS (
         INSERT INTO workflows (organization_id, workspace_id, name)
         SELECT organization_id, id, 'Relay workflow' FROM ws RETURNING id, organization_id, workspace_id
       ), snapshot AS (
         INSERT INTO workflow_draft_snapshots
           (organization_id, workspace_id, workflow_id, source_draft_revision, graph)
         SELECT organization_id, workspace_id, id, 1, $1::jsonb FROM workflow
         RETURNING id, organization_id, workspace_id, workflow_id
       )
       INSERT INTO workflow_draft_test_runs
         (organization_id, workspace_id, workflow_id, snapshot_id, requested_by_id)
       SELECT organization_id, workspace_id, workflow_id, snapshot.id, actor.id FROM snapshot CROSS JOIN actor
       RETURNING id, organization_id, workspace_id, workflow_id, snapshot_id, requested_by_id`,
      [
        JSON.stringify({
          nodes: [
            {
              id: 'start',
              type: 'trigger.manual',
              contractVersion: 1,
              config: {},
            },
            {
              id: 'end',
              type: 'output.result',
              contractVersion: 1,
              config: {},
            },
          ],
          edges: [
            {
              id: 'data',
              sourceNodeId: 'start',
              sourcePortId: 'payload',
              targetNodeId: 'end',
              targetPortId: 'value',
            },
            {
              id: 'label',
              sourceNodeId: 'start',
              sourcePortId: 'requestId',
              targetNodeId: 'end',
              targetPortId: 'label',
            },
          ],
        }),
      ],
    );
    fixture = rows[0];
    const { id } = fixture;
    const state = async () =>
      (
        await database.query(
          'SELECT dispatched_at, lease_token FROM workflow_draft_test_dispatches WHERE run_id = $1',
          [id],
        )
      ).rows[0];
    const jobId = `draft-test-${id}`;
    const unavailable = {
      add: async () => {
        throw new Error('Redis unavailable');
      },
    };
    assert.deepEqual(await relayDraftTestBatch(database, unavailable), {
      dispatched: 0,
      failed: 1,
    });
    const pending = await state();
    assert.equal(pending.dispatched_at, null);
    assert.ok(pending.lease_token);
    assert.deepEqual(await relayDraftTestBatch(database, queue), {
      dispatched: 0,
      failed: 0,
    });

    await queue.add(draftTestJobName, { runId: id }, { jobId });
    await database.query(
      "UPDATE workflow_draft_test_dispatches SET lease_until = clock_timestamp() - interval '1 second' WHERE run_id = $1",
      [id],
    );
    const results = await Promise.all([
      relayDraftTestBatch(database, queue),
      relayDraftTestBatch(database, queue),
    ]);
    assert.equal(
      results.reduce((sum, result) => sum + result.dispatched, 0),
      1,
    );
    assert.ok(results.every((result) => result.failed === 0));
    assert.equal(await queue.getWaitingCount(), 1);
    let job = await queue.getJob(jobId);
    assert.equal(job.name, draftTestJobName);
    assert.deepEqual(job.data, { runId: id });
    const delivered = await state();
    assert.ok(delivered.dispatched_at);
    assert.equal(delivered.lease_token, null);
    const makeRecoveryDue = () =>
      database.query(
        "UPDATE workflow_draft_test_dispatches SET recovery_checked_at = clock_timestamp() - interval '2 minutes' WHERE run_id = $1",
        [id],
      );
    assert.deepEqual(await recoverDraftTestBatch(database, queue), {
      recovered: 0,
      failed: 0,
    });
    await makeRecoveryDue();
    assert.deepEqual(await recoverDraftTestBatch(database, queue), {
      recovered: 0,
      failed: 0,
    });
    assert.equal(await queue.getWaitingCount(), 1);
    await job.remove();
    assert.deepEqual(await recoverDraftTestBatch(database, queue), {
      recovered: 0,
      failed: 0,
    });
    await makeRecoveryDue();
    const recoveries = await Promise.all([
      recoverDraftTestBatch(database, queue),
      recoverDraftTestBatch(database, queue),
    ]);
    assert.equal(
      recoveries.reduce((sum, result) => sum + result.recovered, 0),
      1,
    );
    assert.ok(recoveries.every((result) => result.failed === 0));
    assert.equal(await queue.getWaitingCount(), 1);
    job = await queue.getJob(jobId);
    assert.deepEqual(job.data, { runId: id });
    assert.deepEqual(await state(), delivered);
    const steps = async (runId) =>
      (
        await database.query(
          'SELECT position, node_id, node_type, contract_version, completed_at FROM workflow_draft_test_steps WHERE run_id = $1 ORDER BY position',
          [runId],
        )
      ).rows;
    const failBeforeCompletion = {
      async connect() {
        const client = await database.connect();
        return {
          query(sql, parameters) {
            if (sql.startsWith('UPDATE workflow_draft_test_runs')) {
              throw new Error('Completion interrupted');
            }
            return client.query(sql, parameters);
          },
          release: (discard) => client.release(discard),
        };
      },
    };
    await assert.rejects(
      consumeDraftTestJob(failBeforeCompletion, job),
      /Completion interrupted/,
    );
    assert.deepEqual(await steps(id), []);
    assert.deepEqual(
      (
        await database.query(
          'SELECT status FROM workflow_draft_test_runs WHERE id = $1',
          [id],
        )
      ).rows,
      [{ status: 'admitted' }],
    );
    assert.deepEqual(await relayDraftTestBatch(database, queue), {
      dispatched: 0,
      failed: 0,
    });
    events = new QueueEvents(draftTestQueueName, queueOptions);
    events.on('error', () => {});
    await events.waitUntilReady();
    worker = new Worker(
      draftTestQueueName,
      (job) => consumeDraftTestJob(database, job),
      queueOptions,
    );
    worker.on('error', () => {});
    assert.deepEqual(await job.waitUntilFinished(events, 10_000), {
      status: 'succeeded',
      outputs: [{ nodeId: 'end', value: null, label: id }],
    });
    assert.deepEqual(await consumeDraftTestJob(database, job), {
      status: 'skipped',
    });
    const {
      rows: [run],
    } = await database.query(
      'SELECT status, started_at, finished_at, failure_code FROM workflow_draft_test_runs WHERE id = $1',
      [id],
    );
    assert.equal(run.status, 'succeeded');
    assert.ok(run.started_at);
    assert.ok(run.finished_at >= run.started_at);
    assert.equal(run.failure_code, null);
    const completedSteps = await steps(id);
    assert.deepEqual(
      completedSteps.map(({ completed_at, ...step }) => step),
      [
        {
          position: 1,
          node_id: 'start',
          node_type: 'trigger.manual',
          contract_version: 1,
        },
        {
          position: 2,
          node_id: 'end',
          node_type: 'output.result',
          contract_version: 1,
        },
      ],
    );
    assert.ok(
      completedSteps.every(
        ({ completed_at }) =>
          completed_at >= run.started_at && completed_at <= run.finished_at,
      ),
    );
    await job.remove();
    await makeRecoveryDue();
    assert.deepEqual(await recoverDraftTestBatch(database, queue), {
      recovered: 0,
      failed: 0,
    });
    assert.equal(await queue.getWaitingCount(), 0);

    const {
      rows: [invalid],
    } = await database.query(
      `WITH snapshot AS (
         INSERT INTO workflow_draft_snapshots
           (organization_id, workspace_id, workflow_id, source_draft_revision, graph)
         VALUES ($1, $2, $3, 1, '{"nodes":[],"edges":[]}')
         RETURNING id, organization_id, workspace_id, workflow_id
       )
       INSERT INTO workflow_draft_test_runs
         (organization_id, workspace_id, workflow_id, snapshot_id, requested_by_id)
       SELECT organization_id, workspace_id, workflow_id, id, $4 FROM snapshot RETURNING id`,
      [
        fixture.organization_id,
        fixture.workspace_id,
        fixture.workflow_id,
        fixture.requested_by_id,
      ],
    );
    assert.deepEqual(
      await consumeDraftTestJob(database, {
        name: draftTestJobName,
        data: { runId: invalid.id },
      }),
      { status: 'failed', failureCode: 'INVALID_DRAFT_SNAPSHOT' },
    );
    assert.deepEqual(
      (
        await database.query(
          'SELECT status, failure_code FROM workflow_draft_test_runs WHERE id = $1',
          [invalid.id],
        )
      ).rows,
      [{ status: 'failed', failure_code: 'INVALID_DRAFT_SNAPSHOT' }],
    );
    assert.deepEqual(await steps(invalid.id), []);
  } finally {
    try {
      await Promise.all([worker?.close(), events?.close()]);
      if (fixture) {
        await database.query(
          'DELETE FROM workflow_draft_test_runs WHERE workflow_id = $1',
          [fixture.workflow_id],
        );
        await database.query(
          'DELETE FROM workflow_draft_snapshots WHERE workflow_id = $1',
          [fixture.workflow_id],
        );
        await database.query('DELETE FROM workflows WHERE id = $1', [
          fixture.workflow_id,
        ]);
        await database.query('DELETE FROM workspaces WHERE id = $1', [
          fixture.workspace_id,
        ]);
        await database.query('DELETE FROM organizations WHERE id = $1', [
          fixture.organization_id,
        ]);
        await database.query('DELETE FROM users WHERE id = $1', [
          fixture.requested_by_id,
        ]);
      }
      await queue.obliterate();
    } finally {
      await Promise.all([queue.close(), database.end()]);
    }
  }
});
