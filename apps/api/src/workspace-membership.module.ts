import { Module } from '@nestjs/common';
import { PostgresModule } from './postgres.module';
import { WorkspaceAuditModule } from './workspace-audit.module';
import { WorkspaceDiscoveryController } from './workspace-discovery.controller';
import { WorkspaceMembershipController } from './workspace-membership.controller';

@Module({
  imports: [PostgresModule, WorkspaceAuditModule],
  controllers: [WorkspaceMembershipController, WorkspaceDiscoveryController],
})
export class WorkspaceMembershipModule {}
