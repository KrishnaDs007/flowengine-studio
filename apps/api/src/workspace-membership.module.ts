import { Module } from '@nestjs/common';
import { PostgresModule } from './postgres.module';
import { WorkspaceAuditModule } from './workspace-audit.module';
import { WorkspaceMembershipController } from './workspace-membership.controller';

@Module({
  imports: [PostgresModule, WorkspaceAuditModule],
  controllers: [WorkspaceMembershipController],
})
export class WorkspaceMembershipModule {}
