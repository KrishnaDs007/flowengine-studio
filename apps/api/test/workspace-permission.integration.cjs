const assert = require('node:assert/strict');
const { after, before, test } = require('node:test');
const { Controller, Get, Module } = require('@nestjs/common');
const request = require('supertest');
const { AppModule } = require('../dist/app.module.js');
const { createApi } = require('../dist/create-api.js');
const { PostgresService } = require('../dist/postgres.service.js');
const {
  authenticatedUserId,
  RequireWorkspacePermission,
} = require('../dist/workspace-permission.guard.js');

const organizationId = '00000000-0000-4000-8000-000000000001';
const otherOrganizationId = '00000000-0000-4000-8000-000000000002';
const workspaceId = '00000000-0000-4000-8000-000000000003';
const userId = '00000000-0000-4000-8000-000000000004';
const scope = { organizationId, workspaceId, userId };
const path = (org, workspace) =>
  `/api/v1/test/orgs/${org}/workspaces/${workspace}/runs`;
const lookups = [];
let grant;
let app;

class WorkspaceTestController {
  listRuns() {
    return { runs: [] };
  }
}
const route = WorkspaceTestController.prototype;
const descriptor = Object.getOwnPropertyDescriptor(route, 'listRuns');
Get('runs')(route, 'listRuns', descriptor);
RequireWorkspacePermission('read-runs')(route, 'listRuns', descriptor);
Controller('test/orgs/:organizationId/workspaces/:workspaceId')(
  WorkspaceTestController,
);

class WorkspaceTestModule {}
Module({
  imports: [AppModule],
  controllers: [WorkspaceTestController],
  providers: [
    {
      provide: PostgresService,
      useValue: {
        async findWorkspaceGrant(requestedScope) {
          lookups.push(requestedScope);
          return grant &&
            grant.organizationId === requestedScope.organizationId &&
            grant.workspaceId === requestedScope.workspaceId &&
            grant.userId === requestedScope.userId
            ? grant
            : null;
        },
      },
    },
  ],
})(WorkspaceTestModule);

before(async () => {
  app = await createApi({ logger: false }, WorkspaceTestModule);
  app.use((req, _res, next) => {
    if (req.headers.authorization === 'Bearer test-fixture') {
      req[authenticatedUserId] = userId;
    }
    next();
  });
  await app.init();
});

after(async () => {
  await app?.close();
});

test('rejects unauthenticated requests and ignores an asserted user header', async () => {
  const before = lookups.length;
  await request(app.getHttpServer())
    .get(path(organizationId, workspaceId))
    .set('X-User-Id', userId)
    .expect(401);
  assert.equal(lookups.length, before);
});

test('rejects malformed scope without querying PostgreSQL', async () => {
  const before = lookups.length;
  await request(app.getHttpServer())
    .get(path(organizationId, 'invalid'))
    .set('Authorization', 'Bearer test-fixture')
    .expect(400);
  assert.equal(lookups.length, before);
});

test('returns 404 for cross-tenant or missing grants', async () => {
  grant = { ...scope, role: 'operator' };
  await request(app.getHttpServer())
    .get(path(otherOrganizationId, workspaceId))
    .set('Authorization', 'Bearer test-fixture')
    .expect(404);
  assert.deepEqual(lookups.at(-1), {
    ...scope,
    organizationId: otherOrganizationId,
  });

  grant = null;
  await request(app.getHttpServer())
    .get(path(organizationId, workspaceId))
    .set('Authorization', 'Bearer test-fixture')
    .expect(404);
});

test('allows the matching role and denies an insufficient role', async () => {
  grant = { ...scope, role: 'editor' };
  await request(app.getHttpServer())
    .get(path(organizationId, workspaceId))
    .set('Authorization', 'Bearer test-fixture')
    .expect(403);
  grant = { ...scope, role: 'operator' };
  await request(app.getHttpServer())
    .get(path(organizationId, workspaceId))
    .set('Authorization', 'Bearer test-fixture')
    .expect(200, { runs: [] });
  assert.deepEqual(lookups.at(-1), scope);
});
