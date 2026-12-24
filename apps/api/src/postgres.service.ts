import { Injectable, Logger, type OnModuleDestroy } from '@nestjs/common';
import { Pool } from 'pg';
import { findWorkspaceGrant } from './workspace-grants';
import type { WorkspaceGrant, WorkspaceScope } from './workspace-permissions';

@Injectable()
export class PostgresService implements OnModuleDestroy {
  private readonly logger = new Logger(PostgresService.name);
  private pool?: Pool;

  async findWorkspaceGrant(
    scope: WorkspaceScope,
  ): Promise<WorkspaceGrant | null> {
    this.pool ??= this.createPool();
    return findWorkspaceGrant(this.pool, scope);
  }

  async onModuleDestroy(): Promise<void> {
    await this.pool?.end();
  }

  private createPool(): Pool {
    const connectionString = process.env.DATABASE_URL;
    if (!connectionString) {
      throw new Error('DATABASE_URL is required for PostgreSQL access.');
    }

    const url = URL.parse(connectionString);
    if (
      !url?.hostname ||
      !['postgres:', 'postgresql:'].includes(url.protocol)
    ) {
      throw new Error('DATABASE_URL must be a PostgreSQL connection URL.');
    }

    const pool = new Pool({
      connectionString,
      max: 5,
      connectionTimeoutMillis: 5_000,
      idleTimeoutMillis: 30_000,
      statement_timeout: 10_000,
    });
    pool.on('error', () => {
      this.logger.error('An idle PostgreSQL connection failed.');
    });
    return pool;
  }
}
