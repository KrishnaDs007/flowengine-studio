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
import { isISO8601 } from 'class-validator';
import { PostgresService } from './postgres.service';
import { isAuditAction, isAuditTargetType } from './workspace-audit-writer';
import { makeWorkspacePage, readWorkspacePage } from './workspace-pagination';
import {
  authorizedWorkspace,
  RequireWorkspacePermission,
  type WorkspaceRequest,
} from './workspace-permission.guard';

function parseAuditTime(value: unknown): string | undefined {
  if (value === undefined) {
    return undefined;
  }
  const match =
    typeof value === 'string'
      ? /^((?!0000)\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d)(?:\.(\d{1,6}))?Z$/.exec(
          value,
        )
      : null;
  if (
    !match ||
    match[0] !== value ||
    !isISO8601(match[0], { strict: true, strictSeparator: true })
  ) {
    throw new BadRequestException();
  }
  const [, seconds, fraction = ''] = match;
  return `${seconds}.${fraction.padEnd(6, '0')}Z`;
}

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
    @Query('targetId', new ParseUUIDPipe({ optional: true }))
    targetId?: string,
    @Query('targetType') targetType?: string,
    @Query('from') from?: string,
    @Query('before') before?: string,
  ) {
    const scope = request[authorizedWorkspace];
    if (!scope) {
      throw new ForbiddenException();
    }
    if (
      (action !== undefined && !isAuditAction(action)) ||
      (targetType !== undefined && !isAuditTargetType(targetType))
    ) {
      throw new BadRequestException();
    }
    const createdFrom = parseAuditTime(from);
    const createdBefore = parseAuditTime(before);
    if (createdFrom && createdBefore && createdFrom >= createdBefore) {
      throw new BadRequestException();
    }
    const page = readWorkspacePage(limit, cursor);
    const events = await this.postgres.listWorkspaceAuditEvents(
      scope,
      page.cursor,
      page.fetchLimit,
      {
        action,
        actorUserId,
        requestId,
        targetId,
        targetType,
        createdFrom,
        createdBefore,
      },
    );
    return makeWorkspacePage(events, limit, (event) => event.id);
  }
}
