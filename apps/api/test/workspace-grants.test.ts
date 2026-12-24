import { describe, expect, it, vi } from 'vitest';
import { findWorkspaceGrant } from '../src/workspace-grants';

const scope = {
  organizationId: 'org-a',
  workspaceId: 'workspace-a',
  userId: 'user-a',
};

describe('workspace grant lookup', () => {
  it('binds all scope parameters and returns the selected role', async () => {
    const query = vi.fn().mockResolvedValue({ rows: [{ role: 'editor' }] });

    await expect(findWorkspaceGrant({ query }, scope)).resolves.toEqual({
      ...scope,
      role: 'editor',
    });
    expect(query).toHaveBeenCalledExactlyOnceWith(
      expect.stringContaining(
        'organization_id = $1 AND workspace_id = $2 AND user_id = $3',
      ),
      [scope.organizationId, scope.workspaceId, scope.userId],
    );
  });

  it('returns null when no grant matches', async () => {
    const query = vi.fn().mockResolvedValue({ rows: [] });
    await expect(findWorkspaceGrant({ query }, scope)).resolves.toBeNull();
  });

  it('propagates a database failure', async () => {
    const failure = new Error('Database unavailable');
    const query = vi.fn().mockRejectedValue(failure);
    await expect(findWorkspaceGrant({ query }, scope)).rejects.toBe(failure);
  });
});
