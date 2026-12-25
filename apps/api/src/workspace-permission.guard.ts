import {
  applyDecorators,
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  SetMetadata,
  UnauthorizedException,
  UseGuards,
  type CanActivate,
  type ExecutionContext,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { isUUID } from 'class-validator';
import { PostgresService } from './postgres.service';
import {
  authenticatedSession,
  SessionAuthenticationGuard,
  type SessionRequest,
} from './session-authentication.guard';
import {
  canPerformWorkspaceAction,
  type WorkspaceAction,
  type WorkspaceScope,
} from './workspace-permissions';

const workspaceAction = Symbol('workspaceAction');
export const authorizedWorkspace = Symbol('authorizedWorkspace');

export type WorkspaceRequest = SessionRequest & {
  params: { organizationId?: string; workspaceId?: string };
  [authorizedWorkspace]?: WorkspaceScope & { action: WorkspaceAction };
};

@Injectable()
export class WorkspacePermissionGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly postgres: PostgresService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<WorkspaceRequest>();
    const userId = request[authenticatedSession]?.userId;
    if (!userId || !isUUID(userId)) {
      throw new UnauthorizedException();
    }

    const { organizationId, workspaceId } = request.params;
    if (
      !organizationId ||
      !workspaceId ||
      !isUUID(organizationId) ||
      !isUUID(workspaceId)
    ) {
      throw new BadRequestException();
    }

    const scope = { organizationId, workspaceId, userId };
    const grant = await this.postgres.findWorkspaceGrant(scope);
    if (!grant) {
      throw new NotFoundException();
    }

    const action = this.reflector.get<WorkspaceAction | undefined>(
      workspaceAction,
      context.getHandler(),
    );
    if (!action || !canPerformWorkspaceAction(scope, grant, action)) {
      throw new ForbiddenException();
    }

    request[authorizedWorkspace] = { ...scope, action };
    return true;
  }
}

export function RequireWorkspacePermission(action: WorkspaceAction) {
  return applyDecorators(
    SetMetadata(workspaceAction, action),
    UseGuards(SessionAuthenticationGuard, WorkspacePermissionGuard),
  );
}
