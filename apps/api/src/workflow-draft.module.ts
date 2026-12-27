import { Module } from '@nestjs/common';
import { PostgresModule } from './postgres.module';
import { WorkspaceAuditModule } from './workspace-audit.module';
import { WorkflowDraftController } from './workflow-draft.controller';

@Module({
  imports: [PostgresModule, WorkspaceAuditModule],
  controllers: [WorkflowDraftController],
})
export class WorkflowDraftModule {}
