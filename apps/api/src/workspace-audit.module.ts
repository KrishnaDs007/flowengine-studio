import { Module } from '@nestjs/common';
import { PostgresModule } from './postgres.module';
import { WorkspaceAuditWriter } from './workspace-audit-writer';

@Module({
  imports: [PostgresModule],
  providers: [WorkspaceAuditWriter],
  exports: [WorkspaceAuditWriter],
})
export class WorkspaceAuditModule {}
