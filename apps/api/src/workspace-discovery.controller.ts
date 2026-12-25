import {
  Controller,
  DefaultValuePipe,
  Get,
  Header,
  ParseIntPipe,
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

@Controller('workspaces')
export class WorkspaceDiscoveryController {
  constructor(private readonly postgres: PostgresService) {}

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
