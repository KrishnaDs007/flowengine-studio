import { Module } from '@nestjs/common';
import { PostgresModule } from './postgres.module';
import { WorkspaceAuditWriter } from './workspace-audit-writer';
import { WorkspaceAuditController } from './workspace-audit.controller';

@Module({
  imports: [PostgresModule],
  controllers: [WorkspaceAuditController],
  providers: [WorkspaceAuditWriter],
  exports: [WorkspaceAuditWriter],
})
export class WorkspaceAuditModule {}
