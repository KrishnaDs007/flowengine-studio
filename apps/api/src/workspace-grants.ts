import type {
  WorkspaceGrant,
  WorkspaceRole,
  WorkspaceScope,
} from './workspace-permissions';

type GrantDatabase = {
  query(
    sql: string,
    parameters: [string, string, string],
  ): Promise<{
    rows: { role: WorkspaceRole }[];
  }>;
};

export async function findWorkspaceGrant(
  database: GrantDatabase,
  scope: WorkspaceScope,
): Promise<WorkspaceGrant | null> {
  const { organizationId, workspaceId, userId } = scope;
  const { rows } = await database.query(
    `SELECT role
     FROM workspace_memberships
     WHERE organization_id = $1 AND workspace_id = $2 AND user_id = $3`,
    [organizationId, workspaceId, userId],
  );
  const grant = rows[0];
  return grant
    ? { organizationId, workspaceId, userId, role: grant.role }
    : null;
}
