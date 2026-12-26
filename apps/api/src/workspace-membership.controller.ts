import {
  Body,
  ConflictException,
  Controller,
  Delete,
  DefaultValuePipe,
  ForbiddenException,
  Get,
  Header,
  HttpCode,
  HttpStatus,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  ParseIntPipe,
  Patch,
  Post,
  Query,
  Req,
  Res,
} from '@nestjs/common';
import { IsIn, IsUUID } from 'class-validator';
import type { ServerResponse } from 'node:http';
import { DatabaseError } from 'pg';
import { PostgresService, type PostgresTransaction } from './postgres.service';
import { WorkspaceAuditWriter } from './workspace-audit-writer';
import { findWorkspaceGrant } from './workspace-grants';
import { makeWorkspacePage, readWorkspacePage } from './workspace-pagination';
import {
  authorizedWorkspace,
  RequireWorkspacePermission,
  type WorkspaceRequest,
} from './workspace-permission.guard';
import {
  canPerformWorkspaceAction,
  workspaceRoles,
  type WorkspaceRole,
  type WorkspaceScope,
} from './workspace-permissions';

class WorkspaceRoleInput {
  @IsIn(workspaceRoles)
  role!: WorkspaceRole;
}

class GrantWorkspaceMembership extends WorkspaceRoleInput {
  @IsUUID()
  userId!: string;
}

@Controller('organizations/:organizationId/workspaces/:workspaceId/memberships')
export class WorkspaceMembershipController {
  constructor(
    private readonly audit: WorkspaceAuditWriter,
    private readonly postgres: PostgresService,
  ) {}

  @Get()
  @RequireWorkspacePermission('manage-memberships')
  @Header('Cache-Control', 'no-store')
  async list(
    @Req() request: WorkspaceRequest,
    @Query('limit', new DefaultValuePipe(25), ParseIntPipe) limit: number,
    @Query('cursor') cursor?: string,
  ) {
    const scope = request[authorizedWorkspace];
    if (!scope) {
      throw new ForbiddenException();
    }
    const page = readWorkspacePage(limit, cursor);
    const members = await this.postgres.listWorkspaceMembers(
      scope,
      page.cursor,
      page.fetchLimit,
    );
    return makeWorkspacePage(members, limit, (member) => member.userId);
  }

  @Post()
  @RequireWorkspacePermission('manage-memberships')
  async grant(
    @Req() request: WorkspaceRequest,
    @Res({ passthrough: true }) response: ServerResponse,
    @Body() input: GrantWorkspaceMembership,
  ) {
    return this.audit.runMutation(
      request,
      response,
      'membership.granted',
      async (transaction, scope) => {
        await lockWorkspaceForMembershipChange(transaction, scope);
        try {
          const { rows } = await transaction.query<{
            userId: string;
            role: WorkspaceRole;
          }>(
            `INSERT INTO workspace_memberships (organization_id, workspace_id, user_id, role)
             SELECT organization_id, $2::uuid, user_id, $4::workspace_role
             FROM organization_memberships
             WHERE organization_id = $1 AND user_id = $3
             FOR KEY SHARE
             RETURNING user_id AS "userId", role`,
            [scope.organizationId, scope.workspaceId, input.userId, input.role],
          );
          const membership = rows[0];
          if (!membership) {
            throw new NotFoundException();
          }
          return { result: membership, targetId: membership.userId };
        } catch (error) {
          if (
            error instanceof DatabaseError &&
            error.code === '23505' &&
            error.constraint === 'workspace_memberships_pkey'
          ) {
            throw new ConflictException();
          }
          throw error;
        }
      },
    );
  }

  @Patch(':userId')
  @RequireWorkspacePermission('manage-memberships')
  async changeRole(
    @Req() request: WorkspaceRequest,
    @Res({ passthrough: true }) response: ServerResponse,
    @Param('userId', new ParseUUIDPipe()) userId: string,
    @Body() input: WorkspaceRoleInput,
  ) {
    return this.audit.runMutation(
      request,
      response,
      'membership.role_changed',
      async (transaction, scope) => {
        await lockWorkspaceForMembershipChange(transaction, scope);
        const key = [scope.organizationId, scope.workspaceId, userId];
        const currentRole = await readTargetRole(transaction, scope, userId);
        if (currentRole === input.role) {
          throw new ConflictException();
        }
        if (currentRole === 'admin') {
          await requireAnotherAdmin(transaction, scope, userId);
        }
        const { rows } = await transaction.query<{
          userId: string;
          role: WorkspaceRole;
        }>(
          `UPDATE workspace_memberships SET role = $4
           WHERE organization_id = $1 AND workspace_id = $2 AND user_id = $3
           RETURNING user_id AS "userId", role`,
          [...key, input.role],
        );
        const membership = rows[0];
        return {
          result: membership,
          targetId: membership.userId,
          roleChange: { previousRole: currentRole, newRole: membership.role },
        };
      },
    );
  }

  @Delete(':userId')
  @RequireWorkspacePermission('manage-memberships')
  @HttpCode(HttpStatus.NO_CONTENT)
  async revoke(
    @Req() request: WorkspaceRequest,
    @Res({ passthrough: true }) response: ServerResponse,
    @Param('userId', new ParseUUIDPipe()) userId: string,
  ): Promise<void> {
    await this.audit.runMutation(
      request,
      response,
      'membership.revoked',
      async (transaction, scope) => {
        await lockWorkspaceForMembershipChange(transaction, scope);
        if ((await readTargetRole(transaction, scope, userId)) === 'admin') {
          await requireAnotherAdmin(transaction, scope, userId);
        }
        const { rows } = await transaction.query<{ user_id: string }>(
          `DELETE FROM workspace_memberships
           WHERE organization_id = $1 AND workspace_id = $2 AND user_id = $3
           RETURNING user_id`,
          [scope.organizationId, scope.workspaceId, userId],
        );
        const membership = rows[0];
        if (!membership) {
          throw new NotFoundException();
        }
        return { result: undefined, targetId: membership.user_id };
      },
    );
  }
}

async function lockWorkspaceForMembershipChange(
  transaction: PostgresTransaction,
  scope: WorkspaceScope,
): Promise<void> {
  // All workspace grant mutations take this lock before reading any membership rows.
  const { rows } = await transaction.query(
    'SELECT id FROM workspaces WHERE organization_id = $1 AND id = $2 FOR NO KEY UPDATE',
    [scope.organizationId, scope.workspaceId],
  );
  const grant = rows.length
    ? await findWorkspaceGrant(transaction, scope)
    : null;
  if (!grant) {
    throw new NotFoundException();
  }
  if (!canPerformWorkspaceAction(scope, grant, 'manage-memberships')) {
    throw new ForbiddenException();
  }
}

async function readTargetRole(
  transaction: PostgresTransaction,
  scope: WorkspaceScope,
  targetUserId: string,
): Promise<WorkspaceRole> {
  const { rows } = await transaction.query<{ role: WorkspaceRole }>(
    `SELECT role FROM workspace_memberships
     WHERE organization_id = $1 AND workspace_id = $2 AND user_id = $3
     FOR UPDATE`,
    [scope.organizationId, scope.workspaceId, targetUserId],
  );
  const member = rows[0];
  if (!member) {
    throw new NotFoundException();
  }
  return member.role;
}

async function requireAnotherAdmin(
  transaction: PostgresTransaction,
  scope: WorkspaceScope,
  targetUserId: string,
): Promise<void> {
  const { rows } = await transaction.query(
    `SELECT 1 FROM workspace_memberships
     WHERE organization_id = $1 AND workspace_id = $2 AND user_id <> $3 AND role = 'admin'
     LIMIT 1`,
    [scope.organizationId, scope.workspaceId, targetUserId],
  );
  if (!rows.length) {
    throw new ConflictException();
  }
}
