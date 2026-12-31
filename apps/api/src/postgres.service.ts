import { Injectable, Logger, type OnModuleDestroy } from '@nestjs/common';
import { DatabaseError, Pool, type PoolClient } from 'pg';
import type {
  AuditAction,
  AuditTargetType,
  WorkspaceAuditEntry,
} from './workspace-audit-writer';
import { findWorkspaceGrant } from './workspace-grants';
import type { WorkspaceCursor } from './workspace-pagination';
import type {
  WorkspaceGrant,
  WorkspaceRole,
  WorkspaceScope,
} from './workspace-permissions';

export type PostgresTransaction = Pick<PoolClient, 'query'>;

type WorkflowDraft = {
  workflowId: string;
  name: string;
  revision: number;
  graph: Record<string, unknown>;
};

type DraftTestTransition =
  | { status: 'running' | 'succeeded' }
  | { status: 'failed'; failureCode: string };

type WorkflowVersionSummary = {
  versionId: string;
  workflowId: string;
  number: number;
  sourceDraftRevision: number;
  publishedAt: string;
};

const workflowVersionSummaryColumns = `id AS "versionId", workflow_id AS "workflowId", number,
  source_draft_revision AS "sourceDraftRevision",
  to_char(published_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS "publishedAt"`;

type WorkspaceAuditEvent = WorkspaceCursor & {
  actorUserId: string;
  action: string;
  targetType: string;
  targetId: string;
  requestId: string;
  previousRole: WorkspaceRole | null;
  newRole: WorkspaceRole | null;
};

const workspaceAuditQuery = `SELECT id, actor_user_id AS "actorUserId", action, target_type AS "targetType",
       target_id AS "targetId", request_id AS "requestId",
       previous_role AS "previousRole", new_role AS "newRole",
       to_char(created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS "createdAt"
FROM audit_events
WHERE organization_id = $1 AND workspace_id = $2`;

type UserWorkspace = {
  organizationId: string;
  organizationName: string;
  workspaceId: string;
  workspaceName: string;
  role: WorkspaceRole;
  createdAt: string;
};

type UserOrganization = {
  organizationId: string;
  organizationName: string;
  createdAt: string;
};

const userOrganizationQuery = `SELECT membership.organization_id AS "organizationId", org.name AS "organizationName",
       to_char(membership.created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS "createdAt"
FROM organization_memberships AS membership
JOIN organizations AS org ON org.id = membership.organization_id
WHERE membership.user_id = $1`;

const userWorkspaceQuery = `SELECT membership.organization_id AS "organizationId", org.name AS "organizationName",
       membership.workspace_id AS "workspaceId", workspace.name AS "workspaceName",
       membership.role, to_char(membership.created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS "createdAt"
FROM workspace_memberships AS membership
JOIN workspaces AS workspace
  ON workspace.organization_id = membership.organization_id AND workspace.id = membership.workspace_id
JOIN organizations AS org ON org.id = membership.organization_id
WHERE membership.user_id = $1`;

@Injectable()
export class PostgresService implements OnModuleDestroy {
  private readonly logger = new Logger(PostgresService.name);
  private pool?: Pool;

  async findDraftTestRun(
    scope: WorkspaceScope,
    workflowId: string,
    runId: string,
  ) {
    const { rows } = await this.getPool().query<{
      runId: string;
      workflowId: string;
      sourceDraftRevision: number;
      admittedAt: string;
      status: 'admitted' | DraftTestTransition['status'];
      startedAt: string | null;
      finishedAt: string | null;
      failureCode: string | null;
    }>(
      `SELECT run.id AS "runId", run.workflow_id AS "workflowId",
              snapshot.source_draft_revision AS "sourceDraftRevision",
              to_char(run.admitted_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS "admittedAt",
              run.status, run.failure_code AS "failureCode",
              to_char(run.started_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS "startedAt",
              to_char(run.finished_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS "finishedAt"
       FROM workflow_draft_test_runs AS run
       JOIN workflow_draft_snapshots AS snapshot
         ON (run.organization_id, run.workspace_id, run.workflow_id, run.snapshot_id) =
            (snapshot.organization_id, snapshot.workspace_id, snapshot.workflow_id, snapshot.id)
       WHERE run.organization_id = $1 AND run.workspace_id = $2 AND run.workflow_id = $3
         AND run.id = $4 AND run.requested_by_id = $5`,
      [
        scope.organizationId,
        scope.workspaceId,
        workflowId,
        runId,
        scope.userId,
      ],
    );
    return rows[0] ?? null;
  }

  async listDraftTestSteps(
    scope: WorkspaceScope,
    workflowId: string,
    runId: string,
  ) {
    const { rows } = await this.getPool().query<{
      item: {
        position: number;
        nodeId: string;
        nodeType: string;
        contractVersion: number;
        completedAt: string;
      } | null;
    }>(
      `SELECT CASE WHEN step.position IS NOT NULL THEN jsonb_build_object(
         'position', step.position, 'nodeId', step.node_id, 'nodeType', step.node_type,
         'contractVersion', step.contract_version, 'completedAt',
         to_char(step.completed_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')
       ) END AS item
       FROM workflow_draft_test_runs AS run
       LEFT JOIN workflow_draft_test_steps AS step ON step.run_id = run.id
       WHERE run.organization_id = $1 AND run.workspace_id = $2 AND run.workflow_id = $3
         AND run.id = $4 AND run.requested_by_id = $5
       ORDER BY step.position`,
      [
        scope.organizationId,
        scope.workspaceId,
        workflowId,
        runId,
        scope.userId,
      ],
    );
    return rows.length
      ? rows.flatMap(({ item }) => (item ? [item] : []))
      : null;
  }

  async transitionDraftTestRun(
    scope: Pick<WorkspaceScope, 'organizationId' | 'workspaceId'>,
    workflowId: string,
    runId: string,
    transition: DraftTestTransition,
  ): Promise<boolean> {
    const starting = transition.status === 'running';
    const { rowCount } = await this.getPool().query(
      `UPDATE workflow_draft_test_runs
       SET status = $5::workflow_draft_test_status,
           started_at = CASE WHEN $5 = 'running' THEN clock_timestamp() ELSE started_at END,
           finished_at = CASE WHEN $5 = 'running' THEN NULL ELSE clock_timestamp() END,
           failure_code = $6
       WHERE organization_id = $1 AND workspace_id = $2 AND workflow_id = $3 AND id = $4
         AND status = $7::workflow_draft_test_status`,
      [
        scope.organizationId,
        scope.workspaceId,
        workflowId,
        runId,
        transition.status,
        transition.status === 'failed' ? transition.failureCode : null,
        starting ? 'admitted' : 'running',
      ],
    );
    return rowCount === 1;
  }

  async listWorkflows(
    scope: Pick<WorkspaceScope, 'organizationId' | 'workspaceId'>,
    cursor: WorkspaceCursor | null,
    limit: number,
  ) {
    const { rows } = await this.getPool().query<{
      workflowId: string;
      name: string;
      revision: number;
      createdAt: string;
    }>(
      `SELECT workflow.id AS "workflowId", workflow.name, draft.revision,
              to_char(workflow.created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS "createdAt"
       FROM workflows AS workflow
       JOIN workflow_drafts AS draft
         ON (draft.organization_id, draft.workspace_id, draft.workflow_id) =
            (workflow.organization_id, workflow.workspace_id, workflow.id)
       WHERE workflow.organization_id = $1 AND workflow.workspace_id = $2
         AND ($3::timestamptz IS NULL OR (workflow.created_at, workflow.id) < ($3::timestamptz, $4::uuid))
       ORDER BY workflow.created_at DESC, workflow.id DESC
       LIMIT $5`,
      [
        scope.organizationId,
        scope.workspaceId,
        cursor?.createdAt ?? null,
        cursor?.id ?? null,
        limit,
      ],
    );
    return rows;
  }

  async createWorkflowDraft(
    scope: Pick<WorkspaceScope, 'organizationId' | 'workspaceId'>,
    name: string,
  ): Promise<WorkflowDraft> {
    const { rows } = await this.getPool().query<WorkflowDraft>(
      `WITH workflow AS (
         INSERT INTO workflows (organization_id, workspace_id, name)
         VALUES ($1, $2, $3)
         RETURNING id, organization_id, workspace_id, name
       ), draft AS (
         INSERT INTO workflow_drafts (organization_id, workspace_id, workflow_id)
         SELECT organization_id, workspace_id, id FROM workflow
         RETURNING workflow_id, revision, graph
       )
       SELECT draft.workflow_id AS "workflowId", workflow.name, draft.revision, draft.graph
       FROM draft JOIN workflow ON workflow.id = draft.workflow_id`,
      [scope.organizationId, scope.workspaceId, name],
    );
    return rows[0];
  }

  async listWorkflowVersions(
    scope: Pick<WorkspaceScope, 'organizationId' | 'workspaceId'>,
    workflowId: string,
    cursor: number | undefined,
    limit: number,
  ): Promise<WorkflowVersionSummary[] | null> {
    const { rows } = await this.getPool().query<{
      item: WorkflowVersionSummary | null;
    }>(
      `SELECT to_jsonb(version) AS item
       FROM workflows AS workflow
       LEFT JOIN LATERAL (
         SELECT ${workflowVersionSummaryColumns}
         FROM workflow_versions
         WHERE organization_id = workflow.organization_id
           AND workspace_id = workflow.workspace_id AND workflow_id = workflow.id
           AND ($4::integer IS NULL OR number < $4::integer)
         ORDER BY number DESC
         LIMIT $5
       ) AS version ON true
       WHERE workflow.organization_id = $1 AND workflow.workspace_id = $2 AND workflow.id = $3
       ORDER BY version.number DESC`,
      [
        scope.organizationId,
        scope.workspaceId,
        workflowId,
        cursor ?? null,
        limit,
      ],
    );
    return rows.length
      ? rows.flatMap(({ item }) => (item ? [item] : []))
      : null;
  }

  async findWorkflowVersion(
    scope: Pick<WorkspaceScope, 'organizationId' | 'workspaceId'>,
    workflowId: string,
    versionId: string,
  ) {
    const { rows } = await this.getPool().query<
      WorkflowVersionSummary & { graph: Record<string, unknown> }
    >(
      `SELECT ${workflowVersionSummaryColumns}, graph
       FROM workflow_versions
       WHERE organization_id = $1 AND workspace_id = $2 AND workflow_id = $3 AND id = $4`,
      [scope.organizationId, scope.workspaceId, workflowId, versionId],
    );
    return rows[0] ?? null;
  }

  async findWorkflowDraft(
    scope: Pick<WorkspaceScope, 'organizationId' | 'workspaceId'>,
    workflowId: string,
  ): Promise<WorkflowDraft | null> {
    const { rows } = await this.getPool().query<WorkflowDraft>(
      `SELECT draft.workflow_id AS "workflowId", workflow.name, draft.revision, draft.graph
       FROM workflow_drafts AS draft
       JOIN workflows AS workflow
         ON (workflow.organization_id, workflow.workspace_id, workflow.id) =
            (draft.organization_id, draft.workspace_id, draft.workflow_id)
       WHERE draft.organization_id = $1 AND draft.workspace_id = $2 AND draft.workflow_id = $3`,
      [scope.organizationId, scope.workspaceId, workflowId],
    );
    return rows[0] ?? null;
  }

  async saveWorkflowDraft(
    scope: Pick<WorkspaceScope, 'organizationId' | 'workspaceId'>,
    workflowId: string,
    expectedRevision: number,
    graph: Record<string, unknown>,
  ): Promise<{ draft: WorkflowDraft | null } | undefined> {
    const { rows } = await this.getPool().query<{
      draft: WorkflowDraft | null;
    }>(
      `WITH updated AS (
         UPDATE workflow_drafts
         SET graph = $5::jsonb, revision = revision + 1, updated_at = CURRENT_TIMESTAMP
         WHERE organization_id = $1 AND workspace_id = $2 AND workflow_id = $3
           AND revision = $4 AND revision < 2147483647
         RETURNING workflow_id, revision, graph
       )
       SELECT CASE WHEN updated.workflow_id IS NOT NULL THEN jsonb_build_object(
         'workflowId', updated.workflow_id, 'name', workflow.name,
         'revision', updated.revision, 'graph', updated.graph
       ) END AS draft
       FROM workflow_drafts AS draft
       JOIN workflows AS workflow
         ON (workflow.organization_id, workflow.workspace_id, workflow.id) =
            (draft.organization_id, draft.workspace_id, draft.workflow_id)
       LEFT JOIN updated ON updated.workflow_id = draft.workflow_id
       WHERE draft.organization_id = $1 AND draft.workspace_id = $2 AND draft.workflow_id = $3`,
      [
        scope.organizationId,
        scope.workspaceId,
        workflowId,
        expectedRevision,
        JSON.stringify(graph),
      ],
    );
    return rows[0];
  }

  async findWorkspaceGrant(
    scope: WorkspaceScope,
  ): Promise<WorkspaceGrant | null> {
    return findWorkspaceGrant(this.getPool(), scope);
  }

  async listUserOrganizations(
    userId: string,
    cursor: WorkspaceCursor | null,
    limit: number,
  ) {
    const { rows } = await this.getPool().query<UserOrganization>(
      `${userOrganizationQuery}
         AND ($2::timestamptz IS NULL OR (membership.created_at, membership.organization_id) < ($2::timestamptz, $3::uuid))
       ORDER BY membership.created_at DESC, membership.organization_id DESC
       LIMIT $4`,
      [userId, cursor?.createdAt ?? null, cursor?.id ?? null, limit],
    );
    return rows;
  }

  async findUserOrganization(
    userId: string,
    organizationId: string,
  ): Promise<UserOrganization | null> {
    const { rows } = await this.getPool().query<UserOrganization>(
      `${userOrganizationQuery} AND membership.organization_id = $2`,
      [userId, organizationId],
    );
    return rows[0] ?? null;
  }

  async listUserWorkspaces(
    userId: string,
    cursor: WorkspaceCursor | null,
    limit: number,
    organizationId: string | null = null,
  ) {
    const { rows } = await this.getPool().query<UserWorkspace>(
      `${userWorkspaceQuery}
         AND ($2::timestamptz IS NULL OR (membership.created_at, membership.workspace_id) < ($2::timestamptz, $3::uuid))
         AND ($5::uuid IS NULL OR membership.organization_id = $5)
       ORDER BY membership.created_at DESC, membership.workspace_id DESC
       LIMIT $4`,
      [
        userId,
        cursor?.createdAt ?? null,
        cursor?.id ?? null,
        limit,
        organizationId,
      ],
    );
    return rows;
  }

  async findUserWorkspace(
    userId: string,
    workspaceId: string,
  ): Promise<UserWorkspace | null> {
    const { rows } = await this.getPool().query<UserWorkspace>(
      `${userWorkspaceQuery} AND membership.workspace_id = $2`,
      [userId, workspaceId],
    );
    return rows[0] ?? null;
  }

  async listWorkspaceMembers(
    scope: Pick<WorkspaceScope, 'organizationId' | 'workspaceId'>,
    cursor: WorkspaceCursor | null,
    limit: number,
  ) {
    const { rows } = await this.getPool().query<{
      userId: string;
      role: WorkspaceRole;
      createdAt: string;
    }>(
      `SELECT user_id AS "userId", role,
              to_char(created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS "createdAt"
       FROM workspace_memberships
       WHERE organization_id = $1 AND workspace_id = $2
         AND ($3::timestamptz IS NULL OR (created_at, user_id) < ($3::timestamptz, $4::uuid))
       ORDER BY created_at DESC, user_id DESC
       LIMIT $5`,
      [
        scope.organizationId,
        scope.workspaceId,
        cursor?.createdAt ?? null,
        cursor?.id ?? null,
        limit,
      ],
    );
    return rows;
  }

  async listWorkspaceAuditEvents(
    scope: Pick<WorkspaceScope, 'organizationId' | 'workspaceId'>,
    cursor: WorkspaceCursor | null,
    limit: number,
    filters: {
      action?: AuditAction;
      actorUserId?: string;
      requestId?: string;
      targetId?: string;
      targetType?: AuditTargetType;
      createdFrom?: string;
      createdBefore?: string;
    },
  ): Promise<WorkspaceAuditEvent[]> {
    const { rows } = await this.getPool().query<WorkspaceAuditEvent>(
      `${workspaceAuditQuery}
         AND ($3::timestamptz IS NULL OR (created_at, id) < ($3::timestamptz, $4::uuid))
         AND ($6::text IS NULL OR action = $6)
         AND ($7::uuid IS NULL OR actor_user_id = $7)
         AND ($8::uuid IS NULL OR request_id = $8)
         AND ($9::timestamptz IS NULL OR created_at >= $9::timestamptz)
         AND ($10::timestamptz IS NULL OR created_at < $10::timestamptz)
         AND ($11::uuid IS NULL OR target_id = $11)
         AND ($12::text IS NULL OR target_type = $12)
       ORDER BY created_at DESC, id DESC
       LIMIT $5`,
      [
        scope.organizationId,
        scope.workspaceId,
        cursor?.createdAt ?? null,
        cursor?.id ?? null,
        limit,
        filters.action ?? null,
        filters.actorUserId ?? null,
        filters.requestId ?? null,
        filters.createdFrom ?? null,
        filters.createdBefore ?? null,
        filters.targetId ?? null,
        filters.targetType ?? null,
      ],
    );
    return rows;
  }

  async findWorkspaceAuditEvent(
    scope: Pick<WorkspaceScope, 'organizationId' | 'workspaceId'>,
    eventId: string,
  ): Promise<WorkspaceAuditEvent | null> {
    const { rows } = await this.getPool().query<WorkspaceAuditEvent>(
      `${workspaceAuditQuery} AND id = $3`,
      [scope.organizationId, scope.workspaceId, eventId],
    );
    return rows[0] ?? null;
  }

  async appendWorkspaceAuditEvent(
    event: WorkspaceAuditEntry,
    connection: PostgresTransaction = this.getPool(),
  ): Promise<void> {
    await connection.query(
      `INSERT INTO audit_events
         (organization_id, workspace_id, actor_user_id, action, target_type, target_id,
          request_id, previous_role, new_role)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
      [
        event.organizationId,
        event.workspaceId,
        event.userId,
        event.action,
        event.targetType,
        event.targetId,
        event.requestId,
        event.roleChange?.previousRole ?? null,
        event.roleChange?.newRole ?? null,
      ],
    );
  }

  async withTransaction<T>(
    operation: (transaction: PostgresTransaction) => Promise<T>,
  ): Promise<T> {
    const client = await this.getPool().connect();
    let discardClient = false;
    try {
      await client.query('BEGIN');
      const result = await operation(client);
      await client.query('COMMIT');
      return result;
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

  async findActiveSessionUser(tokenHash: string): Promise<string | null> {
    const { rows } = await this.getPool().query<{ user_id: string }>(
      `SELECT user_id
       FROM sessions
       WHERE token_hash = $1 AND revoked_at IS NULL AND expires_at > CURRENT_TIMESTAMP`,
      [tokenHash],
    );
    return rows[0]?.user_id ?? null;
  }

  async revokeSession(userId: string, tokenHash: string): Promise<void> {
    await this.getPool().query(
      `UPDATE sessions
       SET revoked_at = CURRENT_TIMESTAMP
       WHERE user_id = $1 AND token_hash = $2 AND revoked_at IS NULL`,
      [userId, tokenHash],
    );
  }

  async findOrEnrollIdentityUser(
    issuer: string,
    subject: string,
  ): Promise<string> {
    const linkedUser = await this.findIdentityUser(issuer, subject);
    if (linkedUser) {
      return linkedUser;
    }

    try {
      const { rows } = await this.getPool().query<{ user_id: string }>(
        `WITH new_user AS (INSERT INTO users DEFAULT VALUES RETURNING id)
         INSERT INTO identities (issuer, subject, user_id)
         SELECT $1, $2, id FROM new_user
         RETURNING user_id`,
        [issuer, subject],
      );
      const user = rows[0];
      if (!user) {
        throw new Error('PostgreSQL did not return the enrolled user.');
      }
      return user.user_id;
    } catch (error) {
      // A conflicting identity rolls back the new user with the rest of the statement.
      if (
        error instanceof DatabaseError &&
        error.code === '23505' &&
        error.constraint === 'identities_issuer_subject_key'
      ) {
        const enrolledUser = await this.findIdentityUser(issuer, subject);
        if (enrolledUser) {
          return enrolledUser;
        }
      }
      throw error;
    }
  }

  private async findIdentityUser(
    issuer: string,
    subject: string,
  ): Promise<string | null> {
    const { rows } = await this.getPool().query<{ user_id: string }>(
      'SELECT user_id FROM identities WHERE issuer = $1 AND subject = $2',
      [issuer, subject],
    );
    return rows[0]?.user_id ?? null;
  }

  async createSession(
    userId: string,
    tokenHash: string,
    previousTokenHash: string | null = null,
  ): Promise<Date> {
    const { rows } = await this.getPool().query<{ expires_at: Date }>(
      `WITH revoked_session AS (
         UPDATE sessions
         SET revoked_at = CURRENT_TIMESTAMP
         WHERE token_hash = $3 AND revoked_at IS NULL AND expires_at > CURRENT_TIMESTAMP
       )
       INSERT INTO sessions (user_id, token_hash, expires_at)
       VALUES ($1, $2, CURRENT_TIMESTAMP + INTERVAL '8 hours')
       RETURNING expires_at`,
      [userId, tokenHash, previousTokenHash],
    );
    const session = rows[0];
    if (!session) {
      throw new Error('PostgreSQL did not return the new session expiry.');
    }
    return session.expires_at;
  }

  private getPool(): Pool {
    this.pool ??= this.createPool();
    return this.pool;
  }

  async onModuleDestroy(): Promise<void> {
    await this.pool?.end();
  }

  private createPool(): Pool {
    const connectionString = process.env.DATABASE_URL;
    if (!connectionString) {
      throw new Error('DATABASE_URL is required for PostgreSQL access.');
    }

    const url = URL.parse(connectionString);
    if (
      !url?.hostname ||
      !['postgres:', 'postgresql:'].includes(url.protocol)
    ) {
      throw new Error('DATABASE_URL must be a PostgreSQL connection URL.');
    }

    const pool = new Pool({
      connectionString,
      max: 5,
      connectionTimeoutMillis: 5_000,
      idleTimeoutMillis: 30_000,
      statement_timeout: 10_000,
    });
    pool.on('error', () => {
      this.logger.error('An idle PostgreSQL connection failed.');
    });
    return pool;
  }
}
