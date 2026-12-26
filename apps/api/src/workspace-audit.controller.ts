import {
  BadRequestException,
  Controller,
  DefaultValuePipe,
  ForbiddenException,
  Get,
  Header,
  NotFoundException,
  Param,
  ParseIntPipe,
  ParseUUIDPipe,
  Query,
  Req,
} from '@nestjs/common';
import { PostgresService } from './postgres.service';
import { isAuditAction } from './workspace-audit-writer';
import { makeWorkspacePage, readWorkspacePage } from './workspace-pagination';
import {
  authorizedWorkspace,
  RequireWorkspacePermission,
  type WorkspaceRequest,
} from './workspace-permission.guard';

@Controller(
  'organizations/:organizationId/workspaces/:workspaceId/audit-events',
)
export class WorkspaceAuditController {
  constructor(private readonly postgres: PostgresService) {}

  @Get(':eventId')
  @RequireWorkspacePermission('read-audit')
  @Header('Cache-Control', 'no-store')
  async get(
    @Req() request: WorkspaceRequest,
    @Param('eventId', new ParseUUIDPipe()) eventId: string,
  ) {
    const scope = request[authorizedWorkspace];
    if (!scope) {
      throw new ForbiddenException();
    }

    const event = await this.postgres.findWorkspaceAuditEvent(scope, eventId);
    if (!event) {
      throw new NotFoundException();
    }
    return event;
  }

  @Get()
  @RequireWorkspacePermission('read-audit')
  @Header('Cache-Control', 'no-store')
  async list(
    @Req() request: WorkspaceRequest,
    @Query('limit', new DefaultValuePipe(25), ParseIntPipe) limit: number,
    @Query('cursor') cursor?: string,
    @Query('action') action?: string,
    @Query('actorUserId', new ParseUUIDPipe({ optional: true }))
    actorUserId?: string,
    @Query('requestId', new ParseUUIDPipe({ optional: true }))
    requestId?: string,
  ) {
    const scope = request[authorizedWorkspace];
    if (!scope) {
      throw new ForbiddenException();
    }
    if (action !== undefined && !isAuditAction(action)) {
      throw new BadRequestException();
    }
    const page = readWorkspacePage(limit, cursor);
    const events = await this.postgres.listWorkspaceAuditEvents(
      scope,
      page.cursor,
      page.fetchLimit,
      { action, actorUserId, requestId },
    );
    return makeWorkspacePage(events, limit, (event) => event.id);
  }
}
