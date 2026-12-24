import { describe, expect, it } from 'vitest';
import { canPerformWorkspaceAction } from '../src/workspace-permissions';

const scope = {
  organizationId: 'org-a',
  workspaceId: 'workspace-a',
  userId: 'user-a',
};

describe('workspace permissions', () => {
  it.each([
    ['manage-memberships', 'admin'],
    ['manage-credentials', 'admin'],
    ['read-audit', 'admin'],
    ['edit-draft', 'editor'],
    ['test-draft', 'editor'],
    ['publish-workflow', 'operator'],
    ['read-runs', 'operator'],
    ['cancel-run', 'operator'],
  ] as const)(
    'allows %s only for %s in the requested scope',
    (action, allowedRole) => {
      for (const role of ['admin', 'editor', 'operator'] as const) {
        expect(
          canPerformWorkspaceAction(scope, { ...scope, role }, action),
        ).toBe(role === allowedRole);
      }
    },
  );

  it('denies a missing grant', () => {
    expect(canPerformWorkspaceAction(scope, null, 'manage-memberships')).toBe(
      false,
    );
  });

  it.each(['organizationId', 'workspaceId', 'userId'] as const)(
    'denies a grant with a different %s',
    (field) => {
      const grant = { ...scope, [field]: 'different', role: 'admin' } as const;
      expect(
        canPerformWorkspaceAction(scope, grant, 'manage-memberships'),
      ).toBe(false);
    },
  );
});
