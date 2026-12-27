import { Module } from '@nestjs/common';
import { PostgresModule } from './postgres.module';
import { WorkflowDraftController } from './workflow-draft.controller';

@Module({
  imports: [PostgresModule],
  controllers: [WorkflowDraftController],
})
export class WorkflowDraftModule {}
