const assert = require('node:assert/strict');
const { test } = require('node:test');
const request = require('supertest');
const { createApi } = require('../dist/create-api.js');
const { PostgresService } = require('../dist/postgres.service.js');

const scope = {
  organizationId: '00000000-0000-0000-0000-000000000001',
  workspaceId: '00000000-0000-0000-0000-000000000002',
  userId: '00000000-0000-0000-0000-000000000003',
};

test('resolves the provider and keeps liveness available without a database URL', async () => {
  const connectionString = process.env.DATABASE_URL;
  delete process.env.DATABASE_URL;
  try {
    const app = await createApi({ logger: false });
    try {
      await app.init();
      await request(app.getHttpServer()).get('/health').expect(200);
      await assert.rejects(app.get(PostgresService).findWorkspaceGrant(scope), {
        message: 'DATABASE_URL is required for PostgreSQL access.',
      });
    } finally {
      await app.close();
    }
  } finally {
    if (connectionString !== undefined)
      process.env.DATABASE_URL = connectionString;
  }
});

test(
  'queries PostgreSQL through the provider and closes its pool with the app',
  { skip: process.env.FLOWENGINE_TEST_POSTGRES !== '1' },
  async () => {
    const app = await createApi({ logger: false });
    const postgres = app.get(PostgresService);
    try {
      await app.init();
      assert.equal(await postgres.findWorkspaceGrant(scope), null);
    } finally {
      await app.close();
    }
    await assert.rejects(postgres.findWorkspaceGrant(scope), /pool.*end/i);
  },
);
