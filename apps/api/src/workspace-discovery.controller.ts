import {
  Controller,
  DefaultValuePipe,
  Get,
  Header,
  NotFoundException,
  Param,
  ParseIntPipe,
  ParseUUIDPipe,
  Query,
  Req,
  UnauthorizedException,
} from '@nestjs/common';
import { PostgresService } from './postgres.service';
import {
  authenticatedSession,
  RequireSession,
  type SessionRequest,
} from './session-authentication.guard';
import { makeWorkspacePage, readWorkspacePage } from './workspace-pagination';
import { listWorkspacePermissions } from './workspace-permissions';

@Controller('workspaces')
export class WorkspaceDiscoveryController {
  constructor(private readonly postgres: PostgresService) {}

  @Get(':workspaceId')
  @RequireSession()
  @Header('Cache-Control', 'no-store')
  async get(
    @Req() request: SessionRequest,
    @Param('workspaceId', new ParseUUIDPipe()) workspaceId: string,
  ) {
    const session = request[authenticatedSession];
    if (!session) {
      throw new UnauthorizedException();
    }

    const workspace = await this.postgres.findUserWorkspace(
      session.userId,
      workspaceId,
    );
    if (!workspace) {
      throw new NotFoundException();
    }
    return {
      ...workspace,
      permissions: listWorkspacePermissions(workspace.role),
    };
  }

  @Get()
  @RequireSession()
  @Header('Cache-Control', 'no-store')
  async list(
    @Req() request: SessionRequest,
    @Query('limit', new DefaultValuePipe(25), ParseIntPipe) limit: number,
    @Query('cursor') cursor?: string,
  ) {
    const session = request[authenticatedSession];
    if (!session) {
      throw new UnauthorizedException();
    }

    const page = readWorkspacePage(limit, cursor);
    const workspaces = await this.postgres.listUserWorkspaces(
      session.userId,
      page.cursor,
      page.fetchLimit,
    );
    return makeWorkspacePage(
      workspaces,
      limit,
      (workspace) => workspace.workspaceId,
    );
  }
}
