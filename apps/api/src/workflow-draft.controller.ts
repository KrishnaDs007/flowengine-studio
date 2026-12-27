import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  ForbiddenException,
  Get,
  Header,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Req,
} from '@nestjs/common';
import { IsInt, IsObject, IsString, Matches, Max, Min } from 'class-validator';
import { DatabaseError } from 'pg';
import { PostgresService } from './postgres.service';
import { validateWorkflowGraph } from './workflow-graph-validation';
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

class SaveWorkflowDraftInput {
  @IsInt()
  @Min(1)
  @Max(2_147_483_647)
  expectedRevision!: number;

  @IsObject()
  graph!: Record<string, unknown>;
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

  @Put(':workflowId/draft')
  @RequireWorkspacePermission('edit-draft')
  @Header('Cache-Control', 'no-store')
  async save(
    @Req() request: WorkspaceRequest,
    @Param('workflowId', new ParseUUIDPipe()) workflowId: string,
    @Body() input: SaveWorkflowDraftInput,
  ) {
    const scope = request[authorizedWorkspace];
    if (!scope) {
      throw new ForbiddenException();
    }
    const { nodes, edges } = input.graph;
    if (!Array.isArray(nodes) || !Array.isArray(edges)) {
      throw new BadRequestException();
    }
    const result = await this.postgres
      .saveWorkflowDraft(scope, workflowId, input.expectedRevision, input.graph)
      .catch((error: unknown) => {
        if (
          error instanceof DatabaseError &&
          ['22P05', '22P02'].includes(error.code ?? '')
        ) {
          throw new BadRequestException();
        }
        throw error;
      });
    if (!result) {
      throw new NotFoundException();
    }
    if (!result.draft) {
      throw new ConflictException();
    }
    return {
      ...result.draft,
      diagnostics: validateWorkflowGraph(nodes, edges),
    };
  }
}
