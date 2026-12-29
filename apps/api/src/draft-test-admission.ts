import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import type { PostgresService, PostgresTransaction } from './postgres.service';
import { validateWorkflowForPublishing } from './workflow-graph-validation';
import { findWorkspaceGrant } from './workspace-grants';
import {
  canPerformWorkspaceAction,
  type WorkspaceScope,
} from './workspace-permissions';

async function requireDraftTestGrant(
  transaction: PostgresTransaction,
  scope: WorkspaceScope,
) {
  const grant = await findWorkspaceGrant(transaction, scope);
  if (!grant) {
    throw new NotFoundException();
  }
  if (!canPerformWorkspaceAction(scope, grant, 'test-draft')) {
    throw new ForbiddenException();
  }
}

// The caller owns the transaction so run admission can commit with the snapshot.
export async function captureDraftTestSnapshot(
  transaction: PostgresTransaction,
  scope: WorkspaceScope,
  workflowId: string,
  expectedRevision: number,
) {
  await requireDraftTestGrant(transaction, scope);
  return captureValidatedDraft(
    transaction,
    scope,
    workflowId,
    expectedRevision,
  );
}

async function captureValidatedDraft(
  transaction: PostgresTransaction,
  scope: WorkspaceScope,
  workflowId: string,
  expectedRevision: number,
) {
  const key = [scope.organizationId, scope.workspaceId, workflowId];
  const { rows: drafts } = await transaction.query<{
    revision: number;
    graph: Record<string, unknown>;
  }>(
    `SELECT revision, graph FROM workflow_drafts
     WHERE organization_id = $1 AND workspace_id = $2 AND workflow_id = $3
     FOR SHARE`,
    key,
  );
  const draft = drafts[0];
  if (!draft) {
    throw new NotFoundException();
  }
  if (draft.revision !== expectedRevision) {
    throw new ConflictException();
  }
  if (validateWorkflowForPublishing(draft.graph).length > 0) {
    throw new UnprocessableEntityException();
  }

  const { rows } = await transaction.query<{
    snapshotId: string;
    sourceDraftRevision: number;
  }>(
    `INSERT INTO workflow_draft_snapshots
       (organization_id, workspace_id, workflow_id, source_draft_revision, graph)
     SELECT organization_id, workspace_id, workflow_id, revision, graph
     FROM workflow_drafts
     WHERE organization_id = $1 AND workspace_id = $2 AND workflow_id = $3
     RETURNING id AS "snapshotId", source_draft_revision AS "sourceDraftRevision"`,
    key,
  );
  return rows[0];
}

export async function admitDraftTestRun(
  postgres: Pick<PostgresService, 'withTransaction'>,
  scope: WorkspaceScope,
  workflowId: string,
  expectedRevision: number,
  idempotencyKey: string,
) {
  if (
    typeof idempotencyKey !== 'string' ||
    idempotencyKey.length === 0 ||
    idempotencyKey.length > 128 ||
    /[^!-~]/u.test(idempotencyKey)
  ) {
    throw new BadRequestException();
  }
  return postgres.withTransaction(async (transaction) => {
    // Serialize retries before checking for an existing run or writing a snapshot.
    const key = [scope.organizationId, scope.workspaceId, workflowId];
    const { rows: workflows } = await transaction.query(
      'SELECT id FROM workflows WHERE organization_id = $1 AND workspace_id = $2 AND id = $3 FOR NO KEY UPDATE',
      key,
    );
    if (!workflows.length) {
      throw new NotFoundException();
    }
    await requireDraftTestGrant(transaction, scope);
    const { rows: existing } = await transaction.query<{
      runId: string;
      snapshotId: string;
      sourceDraftRevision: number;
    }>(
      `SELECT run.id AS "runId", run.snapshot_id AS "snapshotId",
              snapshot.source_draft_revision AS "sourceDraftRevision"
       FROM workflow_draft_test_runs AS run
       JOIN workflow_draft_snapshots AS snapshot
         ON (snapshot.organization_id, snapshot.workspace_id, snapshot.workflow_id, snapshot.id)
          = (run.organization_id, run.workspace_id, run.workflow_id, run.snapshot_id)
       WHERE run.organization_id = $1 AND run.workspace_id = $2 AND run.workflow_id = $3
         AND run.requested_by_id = $4 AND run.idempotency_key = $5`,
      [...key, scope.userId, idempotencyKey],
    );
    const replay = existing[0];
    if (replay) {
      if (replay.sourceDraftRevision !== expectedRevision) {
        throw new ConflictException();
      }
      return replay;
    }
    const snapshot = await captureValidatedDraft(
      transaction,
      scope,
      workflowId,
      expectedRevision,
    );
    const { rows } = await transaction.query<{ runId: string }>(
      `INSERT INTO workflow_draft_test_runs
         (organization_id, workspace_id, workflow_id, snapshot_id, requested_by_id, idempotency_key)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING id AS "runId"`,
      [
        scope.organizationId,
        scope.workspaceId,
        workflowId,
        snapshot.snapshotId,
        scope.userId,
        idempotencyKey,
      ],
    );
    return { ...rows[0], ...snapshot };
  });
}
