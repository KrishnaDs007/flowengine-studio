import { Module } from '@nestjs/common';
import { OrganizationDiscoveryController } from './organization-discovery.controller';
import { PostgresModule } from './postgres.module';
import { WorkspaceAuditModule } from './workspace-audit.module';
import { WorkspaceDiscoveryController } from './workspace-discovery.controller';
import { WorkspaceMembershipController } from './workspace-membership.controller';

@Module({
  imports: [PostgresModule, WorkspaceAuditModule],
  controllers: [
    WorkspaceMembershipController,
    WorkspaceDiscoveryController,
    OrganizationDiscoveryController,
  ],
})
export class WorkspaceMembershipModule {}
