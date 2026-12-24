const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const { after, before, test } = require('node:test');
const { Controller, Get, Module, Post } = require('@nestjs/common');
const request = require('supertest');
const { AppModule } = require('../dist/app.module.js');
const { createApi } = require('../dist/create-api.js');
const { PostgresService } = require('../dist/postgres.service.js');
const {
  RequireWorkspacePermission,
} = require('../dist/workspace-permission.guard.js');
const { RequireSession } = require('../dist/session-authentication.guard.js');

const organizationId = '00000000-0000-4000-8000-000000000001';
const otherOrganizationId = '00000000-0000-4000-8000-000000000002';
const workspaceId = '00000000-0000-4000-8000-000000000003';
const userId = '00000000-0000-4000-8000-000000000004';
const scope = { organizationId, workspaceId, userId };
const path = (org, workspace) =>
  `/api/v1/test/orgs/${org}/workspaces/${workspace}/runs`;
const lookups = [];
const sessionLookups = [];
const token = Buffer.alloc(32, 97).toString('base64url');
const tokenHash = createHash('sha256').update(token).digest('hex');
const cookie = `__Host-flowengine-session=${token}`;
const webOrigin = 'https://studio.example';
let grant;
let app;

class WorkspaceTestController {
  listRuns() {
    return { runs: [] };
  }

  session() {
    return { authenticated: true };
  }

  updateDraft() {
    return { updated: true };
  }

  updateSession() {
    return { updated: true };
  }
}
const route = WorkspaceTestController.prototype;
const descriptor = Object.getOwnPropertyDescriptor(route, 'listRuns');
Get('runs')(route, 'listRuns', descriptor);
RequireWorkspacePermission('read-runs')(route, 'listRuns', descriptor);
const sessionDescriptor = Object.getOwnPropertyDescriptor(route, 'session');
Get('session')(route, 'session', sessionDescriptor);
RequireSession()(route, 'session', sessionDescriptor);
const draftDescriptor = Object.getOwnPropertyDescriptor(route, 'updateDraft');
Post('draft')(route, 'updateDraft', draftDescriptor);
RequireWorkspacePermission('edit-draft')(route, 'updateDraft', draftDescriptor);
const updateSessionDescriptor = Object.getOwnPropertyDescriptor(
  route,
  'updateSession',
);
Post('session')(route, 'updateSession', updateSessionDescriptor);
RequireSession()(route, 'updateSession', updateSessionDescriptor);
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
        async findActiveSessionUser(hash) {
          sessionLookups.push(hash);
          return hash === tokenHash ? userId : null;
        },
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

test('rejects malformed scope without querying workspace grants', async () => {
  const before = lookups.length;
  await request(app.getHttpServer())
    .get(path(organizationId, 'invalid'))
    .set('Cookie', cookie)
    .expect(400);
  assert.equal(lookups.length, before);
});

test('returns 404 for cross-tenant or missing grants', async () => {
  grant = { ...scope, role: 'operator' };
  await request(app.getHttpServer())
    .get(path(otherOrganizationId, workspaceId))
    .set('Cookie', cookie)
    .expect(404);
  assert.deepEqual(lookups.at(-1), {
    ...scope,
    organizationId: otherOrganizationId,
  });

  grant = null;
  await request(app.getHttpServer())
    .get(path(organizationId, workspaceId))
    .set('Cookie', cookie)
    .expect(404);
});

test('allows the matching role and denies an insufficient role', async () => {
  grant = { ...scope, role: 'editor' };
  await request(app.getHttpServer())
    .get(path(organizationId, workspaceId))
    .set('Cookie', cookie)
    .expect(403);
  grant = { ...scope, role: 'operator' };
  await request(app.getHttpServer())
    .get(path(organizationId, workspaceId))
    .set('Cookie', cookie)
    .expect(200, { runs: [] });
  assert.deepEqual(lookups.at(-1), scope);
});

test('rejects malformed and duplicate cookies before looking up a session', async () => {
  const before = sessionLookups.length;
  for (const value of [
    '__Host-flowengine-session=short',
    `${cookie}; ${cookie}`,
  ]) {
    await request(app.getHttpServer())
      .get(path(organizationId, workspaceId))
      .set('Cookie', value)
      .expect(401);
  }
  assert.equal(sessionLookups.length, before);
});

test('hashes the cookie and requires an active session on a session-only route', async () => {
  const url = path(organizationId, workspaceId).replace(/runs$/, 'session');
  const unknown = Buffer.alloc(32, 98).toString('base64url');
  await request(app.getHttpServer())
    .get(url)
    .set('Cookie', `__Host-flowengine-session=${unknown}`)
    .expect(401);
  await request(app.getHttpServer())
    .get(url)
    .set('Cookie', `other=1; ${cookie}`)
    .expect(200, { authenticated: true });
  assert.equal(sessionLookups.at(-1), tokenHash);
});

test('requires an exact trusted origin on both kinds of protected mutation', async (t) => {
  const originalOrigin = process.env.WEB_ORIGIN;
  process.env.WEB_ORIGIN = webOrigin;
  t.after(() => {
    if (originalOrigin === undefined) delete process.env.WEB_ORIGIN;
    else process.env.WEB_ORIGIN = originalOrigin;
  });
  grant = { ...scope, role: 'editor' };

  for (const route of ['draft', 'session']) {
    const url = path(organizationId, workspaceId).replace(/runs$/, route);
    const sessionsBefore = sessionLookups.length;
    const grantsBefore = lookups.length;
    for (const origin of [
      undefined,
      'null',
      'https://other.example',
      'https://studio.example.attacker.example',
      `${webOrigin}:8443`,
    ]) {
      const mutation = request(app.getHttpServer())
        .post(url)
        .set('Cookie', cookie);
      if (origin !== undefined) mutation.set('Origin', origin);
      const response = await mutation
        .set('Host', 'other.example')
        .set('X-Forwarded-Host', 'other.example')
        .expect(403);
      assert.equal(response.body.requestId, response.headers['x-request-id']);
    }
    assert.equal(sessionLookups.length, sessionsBefore);
    assert.equal(lookups.length, grantsBefore);
    await request(app.getHttpServer())
      .post(url)
      .set('Cookie', cookie)
      .set('Origin', webOrigin)
      .expect(201, { updated: true });
  }

  await request(app.getHttpServer())
    .post(path(organizationId, workspaceId).replace(/runs$/, 'draft'))
    .set('Origin', webOrigin)
    .expect(401);
});

test('blocks mutations when WEB_ORIGIN is missing or malformed and keeps protected reads available', async (t) => {
  const originalOrigin = process.env.WEB_ORIGIN;
  t.after(() => {
    if (originalOrigin === undefined) delete process.env.WEB_ORIGIN;
    else process.env.WEB_ORIGIN = originalOrigin;
  });
  const url = path(organizationId, workspaceId).replace(/runs$/, 'session');
  const before = sessionLookups.length;
  for (const configuredOrigin of [
    undefined,
    `${webOrigin}/path`,
    'file:///tmp',
  ]) {
    if (configuredOrigin === undefined) delete process.env.WEB_ORIGIN;
    else process.env.WEB_ORIGIN = configuredOrigin;
    await request(app.getHttpServer())
      .post(url)
      .set('Cookie', cookie)
      .set('Origin', webOrigin)
      .expect(503);
  }
  assert.equal(sessionLookups.length, before);
  await request(app.getHttpServer())
    .get(url)
    .set('Cookie', cookie)
    .expect(200, { authenticated: true });
});
