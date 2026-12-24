import { ForbiddenException, Injectable } from '@nestjs/common';
import { isUUID } from 'class-validator';
import type { ServerResponse } from 'node:http';
import { ensureRequestId } from './http-request.middleware';
import { PostgresService } from './postgres.service';
import {
  authorizedWorkspace,
  type WorkspaceRequest,
} from './workspace-permission.guard';
import type { WorkspaceAction, WorkspaceScope } from './workspace-permissions';

const auditActions = {
  'membership.granted': {
    permission: 'manage-memberships',
    targetType: 'user',
  },
  'membership.revoked': {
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

type AuditAction = keyof typeof auditActions;

export type WorkspaceAuditEntry = WorkspaceScope & {
  action: AuditAction;
  targetType: (typeof auditActions)[AuditAction]['targetType'];
  targetId: string;
  requestId: string;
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
    const scope = request[authorizedWorkspace];
    const event = auditActions[action];
    if (!scope || scope.action !== event?.permission) {
      throw new ForbiddenException();
    }
    if (!isUUID(targetId)) {
      throw new Error('Audit target ID must be a UUID.');
    }

    await this.postgres.appendWorkspaceAuditEvent({
      organizationId: scope.organizationId,
      workspaceId: scope.workspaceId,
      userId: scope.userId,
      action,
      targetType: event.targetType,
      targetId,
      requestId: ensureRequestId(response),
    });
  }
}
