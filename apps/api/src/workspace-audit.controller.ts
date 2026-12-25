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
import { isUUID } from 'class-validator';
import { PostgresService, type AuditCursor } from './postgres.service';
import {
  authorizedWorkspace,
  RequireWorkspacePermission,
  type WorkspaceRequest,
} from './workspace-permission.guard';

function decodeCursor(cursor: string | undefined): AuditCursor | null {
  if (cursor === undefined) {
    return null;
  }
  if (typeof cursor !== 'string' || !/^[A-Za-z0-9_-]{82}$/.test(cursor)) {
    throw new BadRequestException();
  }

  const [timestamp, id] = Buffer.from(cursor, 'base64url')
    .toString('utf8')
    .split('|');
  const createdAt = new Date(timestamp);
  if (
    !Number.isFinite(createdAt.getTime()) ||
    createdAt.toISOString() !== timestamp ||
    !id ||
    !isUUID(id)
  ) {
    throw new BadRequestException();
  }
  return { createdAt, id };
}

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
  ) {
    const scope = request[authorizedWorkspace];
    if (!scope) {
      throw new ForbiddenException();
    }
    if (limit < 1 || limit > 100) {
      throw new BadRequestException();
    }

    const events = await this.postgres.listWorkspaceAuditEvents(
      scope,
      decodeCursor(cursor),
      limit + 1,
    );
    const items = events.slice(0, limit);
    const last = items.at(-1);
    return {
      items,
      nextCursor:
        last && events.length > limit
          ? Buffer.from(`${last.createdAt.toISOString()}|${last.id}`).toString(
              'base64url',
            )
          : null,
    };
  }
}
