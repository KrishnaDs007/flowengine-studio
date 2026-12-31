import { UnrecoverableError } from 'bullmq';
import type { Pool } from 'pg';
import { draftTestJobName } from './draft-test-dispatch';

type DraftResult = { nodeId: string; value: null; label: string | null };
type DraftEvaluation = { triggerId: string; outputs: DraftResult[] };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function evaluateDraft(graph: unknown, runId: string): DraftEvaluation | null {
  if (
    !isRecord(graph) ||
    !Array.isArray(graph.nodes) ||
    !Array.isArray(graph.edges) ||
    graph.nodes.length > 100 ||
    graph.edges.length > 500
  ) {
    return null;
  }
  let triggerId: string | undefined;
  const results = new Map<string, DraftResult>();
  for (const node of graph.nodes) {
    if (
      !isRecord(node) ||
      typeof node.id !== 'string' ||
      !node.id.trim() ||
      node.contractVersion !== 1 ||
      !isRecord(node.config) ||
      node.id === triggerId ||
      results.has(node.id)
    ) {
      return null;
    }
    if (node.type === 'trigger.manual' && triggerId === undefined) {
      triggerId = node.id;
    } else if (node.type === 'output.result') {
      results.set(node.id, { nodeId: node.id, value: null, label: null });
    } else {
      return null;
    }
  }
  if (triggerId === undefined) {
    return null;
  }

  const reached = new Set<string>();
  for (const edge of graph.edges) {
    if (
      !isRecord(edge) ||
      edge.sourceNodeId !== triggerId ||
      typeof edge.targetNodeId !== 'string'
    ) {
      return null;
    }
    const result = results.get(edge.targetNodeId);
    if (!result) {
      return null;
    }
    if (edge.sourcePortId === 'requestId' && edge.targetPortId === 'label') {
      result.label = runId;
    } else if (
      edge.sourcePortId !== 'payload' ||
      edge.targetPortId !== 'value'
    ) {
      return null;
    }
    reached.add(result.nodeId);
  }
  return reached.size === results.size
    ? { triggerId, outputs: [...results.values()] }
    : null;
}

export async function consumeDraftTestJob(
  database: Pick<Pool, 'connect'>,
  job: { name: string; data: unknown },
) {
  if (
    job.name !== draftTestJobName ||
    !isRecord(job.data) ||
    typeof job.data.runId !== 'string' ||
    job.data.runId.length !== 36 ||
    !/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/iu.test(job.data.runId)
  ) {
    throw new UnrecoverableError('Invalid draft-test job.');
  }
  const { runId } = job.data;
  const client = await database.connect();
  let discardClient = false;
  try {
    await client.query('BEGIN');
    const {
      rows: [claimed],
    } = await client.query<{
      organizationId: string;
      workspaceId: string;
      workflowId: string;
      graph: unknown;
    }>(
      `WITH claimed AS (
         UPDATE workflow_draft_test_runs
         SET status = 'running', started_at = clock_timestamp()
         WHERE id = $1 AND status = 'admitted'
         RETURNING organization_id, workspace_id, workflow_id, snapshot_id
       )
       SELECT claimed.organization_id AS "organizationId", claimed.workspace_id AS "workspaceId",
              claimed.workflow_id AS "workflowId", snapshot.graph
       FROM claimed
       JOIN workflow_draft_snapshots AS snapshot
         ON (snapshot.organization_id, snapshot.workspace_id, snapshot.workflow_id, snapshot.id) =
            (claimed.organization_id, claimed.workspace_id, claimed.workflow_id, claimed.snapshot_id)`,
      [runId],
    );
    if (!claimed) {
      await client.query('COMMIT');
      return { status: 'skipped' } as const;
    }

    const evaluation = evaluateDraft(claimed.graph, runId);
    if (evaluation) {
      const steps = [
        { nodeId: evaluation.triggerId, nodeType: 'trigger.manual' },
        ...evaluation.outputs.map(({ nodeId }) => ({
          nodeId,
          nodeType: 'output.result',
        })),
      ];
      await client.query(
        `INSERT INTO workflow_draft_test_steps (run_id, position, node_id, node_type, contract_version)
         SELECT $1, step.position::integer, step.detail->>'nodeId', step.detail->>'nodeType', 1
         FROM jsonb_array_elements($2::jsonb) WITH ORDINALITY AS step(detail, position)`,
        [runId, JSON.stringify(steps)],
      );
    }
    const status = evaluation ? 'succeeded' : 'failed';
    const failureCode = evaluation ? null : 'INVALID_DRAFT_SNAPSHOT';
    await client.query(
      `UPDATE workflow_draft_test_runs
       SET status = $5::workflow_draft_test_status, finished_at = clock_timestamp(), failure_code = $6
       WHERE organization_id = $1 AND workspace_id = $2 AND workflow_id = $3 AND id = $4`,
      [
        claimed.organizationId,
        claimed.workspaceId,
        claimed.workflowId,
        runId,
        status,
        failureCode,
      ],
    );
    await client.query('COMMIT');
    return evaluation
      ? { status, outputs: evaluation.outputs }
      : { status, failureCode };
  } catch (error) {
    try {
      await client.query('ROLLBACK');
    } catch {
      discardClient = true;
    }
    throw error;
  } finally {
    client.release(discardClient);
  }
}
