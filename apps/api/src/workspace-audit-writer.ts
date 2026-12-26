import { ForbiddenException, Injectable } from '@nestjs/common';
import { isUUID } from 'class-validator';
import type { ServerResponse } from 'node:http';
import { ensureRequestId } from './http-request.middleware';
import { PostgresService, type PostgresTransaction } from './postgres.service';
import {
  authorizedWorkspace,
  type WorkspaceRequest,
} from './workspace-permission.guard';
import type {
  WorkspaceAction,
  WorkspaceRole,
  WorkspaceScope,
} from './workspace-permissions';

const auditActions = {
  'membership.granted': {
    permission: 'manage-memberships',
    targetType: 'user',
  },
  'membership.revoked': {
    permission: 'manage-memberships',
    targetType: 'user',
  },
  'membership.role_changed': {
    permission: 'manage-memberships',
    targetType: 'user',
  },
  'credential.created': {
    permission: 'manage-credentials',
    targetType: 'credential',
  },
  'credential.rotated': {
    permission: 'manage-credentials',
    targetType: 'credential',
  },
  'credential.revoked': {
    permission: 'manage-credentials',
    targetType: 'credential',
  },
  'workflow.published': {
    permission: 'publish-workflow',
    targetType: 'workflow',
  },
} as const satisfies Record<
  string,
  { permission: WorkspaceAction; targetType: string }
>;

export type AuditAction = keyof typeof auditActions;
export type AuditTargetType = (typeof auditActions)[AuditAction]['targetType'];

export function isAuditAction(value: unknown): value is AuditAction {
  return typeof value === 'string' && Object.hasOwn(auditActions, value);
}

export function isAuditTargetType(value: unknown): value is AuditTargetType {
  return Object.values(auditActions).some(
    ({ targetType }) => targetType === value,
  );
}

export type WorkspaceAuditEntry = WorkspaceScope & {
  action: AuditAction;
  targetType: AuditTargetType;
  targetId: string;
  requestId: string;
  roleChange?: { previousRole: WorkspaceRole; newRole: WorkspaceRole };
};

@Injectable()
export class WorkspaceAuditWriter {
  constructor(private readonly postgres: PostgresService) {}

  async record(
    request: Pick<WorkspaceRequest, typeof authorizedWorkspace>,
    response: ServerResponse,
    action: AuditAction,
    targetId: string,
  ): Promise<void> {
    const entry = this.prepareEntry(request, response, action);
    await this.append(entry, targetId);
  }

  async runMutation<T>(
    request: Pick<WorkspaceRequest, typeof authorizedWorkspace>,
    response: ServerResponse,
    action: AuditAction,
    mutate: (
      transaction: PostgresTransaction,
      scope: Readonly<WorkspaceScope>,
    ) => Promise<{
      result: T;
      targetId: string;
      roleChange?: WorkspaceAuditEntry['roleChange'];
    }>,
  ): Promise<T> {
    const entry = this.prepareEntry(request, response, action);
    const { organizationId, workspaceId, userId } = entry;
    return this.postgres.withTransaction(async (transaction) => {
      const { result, targetId, roleChange } = await mutate(transaction, {
        organizationId,
        workspaceId,
        userId,
      });
      await this.append({ ...entry, roleChange }, targetId, transaction);
      return result;
    });
  }

  private prepareEntry(
    request: Pick<WorkspaceRequest, typeof authorizedWorkspace>,
    response: ServerResponse,
    action: AuditAction,
  ): Omit<WorkspaceAuditEntry, 'targetId'> {
    const scope = request[authorizedWorkspace];
    const event = auditActions[action];
    if (!scope || scope.action !== event?.permission) {
      throw new ForbiddenException();
    }
    return {
      organizationId: scope.organizationId,
      workspaceId: scope.workspaceId,
      userId: scope.userId,
      action,
      targetType: event.targetType,
      requestId: ensureRequestId(response),
    };
  }

  private async append(
    entry: Omit<WorkspaceAuditEntry, 'targetId'>,
    targetId: string,
    transaction?: PostgresTransaction,
  ): Promise<void> {
    if (!isUUID(targetId)) {
      throw new Error('Audit target ID must be a UUID.');
    }
    await this.postgres.appendWorkspaceAuditEvent(
      { ...entry, targetId },
      transaction,
    );
  }
}
