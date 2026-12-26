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

@Controller('organizations')
export class OrganizationDiscoveryController {
  constructor(private readonly postgres: PostgresService) {}

  @Get(':organizationId')
  @RequireSession()
  @Header('Cache-Control', 'no-store')
  async get(
    @Req() request: SessionRequest,
    @Param('organizationId', new ParseUUIDPipe()) organizationId: string,
  ) {
    const session = request[authenticatedSession];
    if (!session) {
      throw new UnauthorizedException();
    }

    const organization = await this.postgres.findUserOrganization(
      session.userId,
      organizationId,
    );
    if (!organization) {
      throw new NotFoundException();
    }
    return organization;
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
    const organizations = await this.postgres.listUserOrganizations(
      session.userId,
      page.cursor,
      page.fetchLimit,
    );
    return makeWorkspacePage(
      organizations,
      limit,
      (organization) => organization.organizationId,
    );
  }

  @Get(':organizationId/workspaces')
  @RequireSession()
  @Header('Cache-Control', 'no-store')
  async listWorkspaces(
    @Req() request: SessionRequest,
    @Param('organizationId', new ParseUUIDPipe()) organizationId: string,
    @Query('limit', new DefaultValuePipe(25), ParseIntPipe) limit: number,
    @Query('cursor') cursor?: string,
  ) {
    const session = request[authenticatedSession];
    if (!session) {
      throw new UnauthorizedException();
    }
    if (
      !(await this.postgres.findUserOrganization(
        session.userId,
        organizationId,
      ))
    ) {
      throw new NotFoundException();
    }

    const page = readWorkspacePage(limit, cursor);
    const workspaces = await this.postgres.listUserWorkspaces(
      session.userId,
      page.cursor,
      page.fetchLimit,
      organizationId,
    );
    return makeWorkspacePage(
      workspaces,
      limit,
      (workspace) => workspace.workspaceId,
    );
  }
}
