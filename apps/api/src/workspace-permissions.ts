export const workspaceRoles = ['admin', 'editor', 'operator'] as const;
export type WorkspaceRole = (typeof workspaceRoles)[number];

export type WorkspaceAction =
  | 'manage-memberships'
  | 'manage-credentials'
  | 'read-audit'
  | 'read-workflows'
  | 'edit-draft'
  | 'test-draft'
  | 'publish-workflow'
  | 'read-runs'
  | 'cancel-run';

export type WorkspaceScope = {
  organizationId: string;
  workspaceId: string;
  userId: string;
};

export type WorkspaceGrant = WorkspaceScope & { role: WorkspaceRole };

const allowedRoles: Record<WorkspaceAction, readonly WorkspaceRole[]> = {
  'manage-memberships': ['admin'],
  'manage-credentials': ['admin'],
  'read-audit': ['admin'],
  'read-workflows': ['editor', 'operator'],
  'edit-draft': ['editor'],
  'test-draft': ['editor'],
  'publish-workflow': ['operator'],
  'read-runs': ['operator'],
  'cancel-run': ['operator'],
};

export function listWorkspacePermissions(
  role: WorkspaceRole,
): WorkspaceAction[] {
  return (Object.keys(allowedRoles) as WorkspaceAction[]).filter((action) =>
    allowedRoles[action].includes(role),
  );
}

export function canPerformWorkspaceAction(
  scope: WorkspaceScope,
  grant: WorkspaceGrant | null,
  action: WorkspaceAction,
): boolean {
  return (
    grant !== null &&
    grant.organizationId === scope.organizationId &&
    grant.workspaceId === scope.workspaceId &&
    grant.userId === scope.userId &&
    allowedRoles[action].includes(grant.role)
  );
}
