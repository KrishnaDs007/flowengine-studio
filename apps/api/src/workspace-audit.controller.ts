import {
  BadRequestException,
  Controller,
  DefaultValuePipe,
  ForbiddenException,
  Get,
  Header,
  ParseIntPipe,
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

  @Get()
  @RequireWorkspacePermission('read-audit')
  @Header('Cache-Control', 'no-store')
  async list(
    @Req() request: WorkspaceRequest,
    @Query('limit', new DefaultValuePipe(25), ParseIntPipe) limit: number,
    @Query('cursor') cursor?: string,
    @Query('action') action?: string,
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
      action,
    );
    return makeWorkspacePage(events, limit, (event) => event.id);
  }
}
