import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  DefaultValuePipe,
  ForbiddenException,
  Get,
  Header,
  NotFoundException,
  Param,
  ParseIntPipe,
  ParseUUIDPipe,
  PayloadTooLargeException,
  Post,
  Put,
  Query,
  Req,
  Res,
  UnprocessableEntityException,
} from '@nestjs/common';
import { IsInt, IsObject, IsString, Matches, Max, Min } from 'class-validator';
import { DatabaseError } from 'pg';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { admitDraftTestRun } from './draft-test-admission';
import { PostgresService } from './postgres.service';
import {
  hasWorkflowGraphArrays,
  isWorkflowGraphWithinLimits,
} from './workflow-graph-limits';
import {
  validateWorkflowDraftGraph,
  validateWorkflowForPublishing,
} from './workflow-graph-validation';
import { WorkspaceAuditWriter } from './workspace-audit-writer';
import { makeWorkspacePage, readWorkspacePage } from './workspace-pagination';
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

class ExpectedDraftRevision {
  @IsInt()
  @Min(1)
  @Max(2_147_483_647)
  expectedRevision!: number;
}

class SaveWorkflowDraftInput extends ExpectedDraftRevision {
  @IsObject()
  graph!: Record<string, unknown>;
}

@Controller('organizations/:organizationId/workspaces/:workspaceId/workflows')
export class WorkflowDraftController {
  constructor(
    private readonly postgres: PostgresService,
    private readonly audit: WorkspaceAuditWriter,
  ) {}

  @Get()
  @RequireWorkspacePermission('read-workflows')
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
    const workflows = await this.postgres.listWorkflows(
      scope,
      page.cursor,
      page.fetchLimit,
    );
    return makeWorkspacePage(
      workflows,
      limit,
      (workflow) => workflow.workflowId,
    );
  }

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

  @Get(':workflowId/draft/validation')
  @RequireWorkspacePermission('read-workflows')
  @Header('Cache-Control', 'no-store')
  async validateDraft(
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
    const diagnostics = validateWorkflowForPublishing(draft.graph);
    return {
      workflowId: draft.workflowId,
      revision: draft.revision,
      publishable: diagnostics.length === 0,
      diagnostics,
    };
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
    const { graph } = input;
    if (!hasWorkflowGraphArrays(graph)) {
      throw new BadRequestException();
    }
    if (!isWorkflowGraphWithinLimits(graph)) {
      throw new PayloadTooLargeException();
    }
    const result = await this.postgres
      .saveWorkflowDraft(scope, workflowId, input.expectedRevision, graph)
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
      diagnostics: validateWorkflowDraftGraph(graph.nodes, graph.edges),
    };
  }

  @Get(':workflowId/versions')
  @RequireWorkspacePermission('read-workflows')
  @Header('Cache-Control', 'no-store')
  async listVersions(
    @Req() request: WorkspaceRequest,
    @Param('workflowId', new ParseUUIDPipe()) workflowId: string,
    @Query('limit', new DefaultValuePipe(25), ParseIntPipe) limit: number,
    @Query('cursor', new ParseIntPipe({ optional: true })) cursor?: number,
  ) {
    const scope = request[authorizedWorkspace];
    if (!scope) {
      throw new ForbiddenException();
    }
    if (cursor !== undefined && (cursor < 1 || cursor > 2_147_483_647)) {
      throw new BadRequestException();
    }
    const { fetchLimit } = readWorkspacePage(limit);
    const versions = await this.postgres.listWorkflowVersions(
      scope,
      workflowId,
      cursor,
      fetchLimit,
    );
    if (!versions) {
      throw new NotFoundException();
    }
    const items = versions.slice(0, limit);
    return {
      items,
      nextCursor:
        versions.length > limit ? String(items[items.length - 1].number) : null,
    };
  }

  @Get(':workflowId/versions/:versionId')
  @RequireWorkspacePermission('read-workflows')
  @Header('Cache-Control', 'no-store')
  async readVersion(
    @Req() request: WorkspaceRequest,
    @Param('workflowId', new ParseUUIDPipe()) workflowId: string,
    @Param('versionId', new ParseUUIDPipe()) versionId: string,
  ) {
    const scope = request[authorizedWorkspace];
    if (!scope) {
      throw new ForbiddenException();
    }
    const version = await this.postgres.findWorkflowVersion(
      scope,
      workflowId,
      versionId,
    );
    if (!version) {
      throw new NotFoundException();
    }
    return version;
  }

  @Get(':workflowId/draft-test-runs/:runId')
  @RequireWorkspacePermission('test-draft')
  @Header('Cache-Control', 'no-store')
  async readDraftTestRun(
    @Req() request: WorkspaceRequest,
    @Param('workflowId', new ParseUUIDPipe()) workflowId: string,
    @Param('runId', new ParseUUIDPipe()) runId: string,
  ) {
    const scope = request[authorizedWorkspace];
    if (!scope) {
      throw new ForbiddenException();
    }
    const run = await this.postgres.findDraftTestRun(scope, workflowId, runId);
    if (!run) {
      throw new NotFoundException();
    }
    return run;
  }

  @Get(':workflowId/draft-test-runs/:runId/steps')
  @RequireWorkspacePermission('test-draft')
  @Header('Cache-Control', 'no-store')
  async listDraftTestSteps(
    @Req() request: WorkspaceRequest,
    @Param('workflowId', new ParseUUIDPipe()) workflowId: string,
    @Param('runId', new ParseUUIDPipe()) runId: string,
  ) {
    const scope = request[authorizedWorkspace];
    if (!scope) {
      throw new ForbiddenException();
    }
    const items = await this.postgres.listDraftTestSteps(
      scope,
      workflowId,
      runId,
    );
    if (!items) {
      throw new NotFoundException();
    }
    return { items };
  }

  @Post(':workflowId/draft-test-runs')
  @RequireWorkspacePermission('test-draft')
  @Header('Cache-Control', 'no-store')
  async admitDraftTest(
    @Req() request: WorkspaceRequest & Pick<IncomingMessage, 'headersDistinct'>,
    @Param('workflowId', new ParseUUIDPipe()) workflowId: string,
    @Body() input: ExpectedDraftRevision,
  ) {
    const scope = request[authorizedWorkspace];
    if (!scope) {
      throw new ForbiddenException();
    }
    const keys = request.headersDistinct['idempotency-key'];
    if (keys?.length !== 1) {
      throw new BadRequestException();
    }
    const { runId, sourceDraftRevision } = await admitDraftTestRun(
      this.postgres,
      scope,
      workflowId,
      input.expectedRevision,
      keys[0],
    );
    return { runId, sourceDraftRevision };
  }

  @Post(':workflowId/versions')
  @RequireWorkspacePermission('publish-workflow')
  @Header('Cache-Control', 'no-store')
  async publish(
    @Req() request: WorkspaceRequest,
    @Res({ passthrough: true }) response: ServerResponse,
    @Param('workflowId', new ParseUUIDPipe()) workflowId: string,
    @Body() input: ExpectedDraftRevision,
  ) {
    return this.audit.runMutation(
      request,
      response,
      'workflow.published',
      async (transaction, scope) => {
        const key = [scope.organizationId, scope.workspaceId, workflowId];
        // Keep the draft stable and serialize version allocation for this workflow.
        const { rows: drafts } = await transaction.query<{
          revision: number;
          graph: Record<string, unknown>;
        }>(
          `SELECT draft.revision, draft.graph
         FROM workflows AS workflow
         JOIN workflow_drafts AS draft
           ON (draft.organization_id, draft.workspace_id, draft.workflow_id) =
              (workflow.organization_id, workflow.workspace_id, workflow.id)
         WHERE workflow.organization_id = $1 AND workflow.workspace_id = $2 AND workflow.id = $3
         FOR NO KEY UPDATE OF workflow FOR SHARE OF draft`,
          key,
        );
        const draft = drafts[0];
        if (!draft) {
          throw new NotFoundException();
        }
        if (draft.revision !== input.expectedRevision) {
          throw new ConflictException();
        }
        const { graph } = draft;
        if (validateWorkflowForPublishing(graph).length > 0) {
          throw new UnprocessableEntityException();
        }
        const { rows } = await transaction.query<{
          versionId: string;
          number: number;
          sourceDraftRevision: number;
        }>(
          `INSERT INTO workflow_versions (organization_id, workspace_id, workflow_id, number, source_draft_revision, graph)
         SELECT $1, $2, $3, COALESCE(MAX(number), 0) + 1, $4, $5::jsonb
         FROM workflow_versions
         WHERE organization_id = $1 AND workspace_id = $2 AND workflow_id = $3
         RETURNING id AS "versionId", number, source_draft_revision AS "sourceDraftRevision"`,
          [...key, draft.revision, JSON.stringify(graph)],
        );
        return { result: rows[0], targetId: workflowId };
      },
    );
  }
}
