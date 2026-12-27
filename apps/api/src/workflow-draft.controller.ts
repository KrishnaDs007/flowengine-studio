import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  Header,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Post,
  Req,
} from '@nestjs/common';
import { IsString, Matches } from 'class-validator';
import { PostgresService } from './postgres.service';
import {
  authorizedWorkspace,
  RequireWorkspacePermission,
  type WorkspaceRequest,
} from './workspace-permission.guard';

class CreateWorkflowInput {
  @IsString()
  @Matches(/^[^\0]*[^\s\0][^\0]*$/u)
  name!: string;
}

@Controller('organizations/:organizationId/workspaces/:workspaceId/workflows')
export class WorkflowDraftController {
  constructor(private readonly postgres: PostgresService) {}

  @Post()
  @RequireWorkspacePermission('edit-draft')
  @Header('Cache-Control', 'no-store')
  async create(
    @Req() request: WorkspaceRequest,
    @Body() input: CreateWorkflowInput,
  ) {
    const scope = request[authorizedWorkspace];
    if (!scope) {
      throw new ForbiddenException();
    }
    return this.postgres.createWorkflowDraft(scope, input.name.trim());
  }

  @Get(':workflowId/draft')
  @RequireWorkspacePermission('edit-draft')
  @Header('Cache-Control', 'no-store')
  async get(
    @Req() request: WorkspaceRequest,
    @Param('workflowId', new ParseUUIDPipe()) workflowId: string,
  ) {
    const scope = request[authorizedWorkspace];
    if (!scope) {
      throw new ForbiddenException();
    }
    const draft = await this.postgres.findWorkflowDraft(scope, workflowId);
    if (!draft) {
      throw new NotFoundException();
    }
    return draft;
  }
}
