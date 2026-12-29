import {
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

// The caller owns the transaction so run admission can commit with the snapshot.
export async function captureDraftTestSnapshot(
  transaction: PostgresTransaction,
  scope: WorkspaceScope,
  workflowId: string,
  expectedRevision: number,
) {
  const grant = await findWorkspaceGrant(transaction, scope);
  if (!grant) {
    throw new NotFoundException();
  }
  if (!canPerformWorkspaceAction(scope, grant, 'test-draft')) {
    throw new ForbiddenException();
  }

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
) {
  return postgres.withTransaction(async (transaction) => {
    const snapshot = await captureDraftTestSnapshot(
      transaction,
      scope,
      workflowId,
      expectedRevision,
    );
    const { rows } = await transaction.query<{ runId: string }>(
      `INSERT INTO workflow_draft_test_runs
         (organization_id, workspace_id, workflow_id, snapshot_id, requested_by_id)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING id AS "runId"`,
      [
        scope.organizationId,
        scope.workspaceId,
        workflowId,
        snapshot.snapshotId,
        scope.userId,
      ],
    );
    return { ...rows[0], ...snapshot };
  });
}
