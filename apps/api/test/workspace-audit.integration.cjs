const assert = require('node:assert/strict');
const { after, before, test } = require('node:test');
const { Controller, Module, Post, Req, Res } = require('@nestjs/common');
const request = require('supertest');
const { AppModule } = require('../dist/app.module.js');
const { createApi } = require('../dist/create-api.js');
const { PostgresModule } = require('../dist/postgres.module.js');
const { PostgresService } = require('../dist/postgres.service.js');
const { WorkspaceAuditWriter } = require('../dist/workspace-audit-writer.js');
const { WorkspaceAuditModule } = require('../dist/workspace-audit.module.js');
const {
  RequireWorkspacePermission,
} = require('../dist/workspace-permission.guard.js');

const organizationId = '00000000-0000-4000-8000-000000000001';
const workspaceId = '00000000-0000-4000-8000-000000000002';
const userId = '00000000-0000-4000-8000-000000000003';
const targetId = '00000000-0000-4000-8000-000000000004';
const otherOrg = '00000000-0000-4000-8000-000000000005';
const path = (org) =>
  `/api/v1/test/orgs/${org}/workspaces/${workspaceId}/audit`;
const origin = 'https://studio.example';
const cookie = `__Host-flowengine-session=${Buffer.alloc(32, 97).toString('base64url')}`;
const originalOrigin = process.env.WEB_ORIGIN;
const inserts = [];
let app;

class AuditTestController {
  constructor(audit) {
    this.audit = audit;
  }

  async rotate(req, res) {
    await this.audit.record(req, res, 'credential.rotated', targetId);
  }

  async grant(req, res) {
    await this.audit.record(req, res, 'membership.granted', targetId);
  }
}

Reflect.defineMetadata(
  'design:paramtypes',
  [WorkspaceAuditWriter],
  AuditTestController,
);
const route = AuditTestController.prototype;
for (const handler of ['rotate', 'grant']) {
  const descriptor = Object.getOwnPropertyDescriptor(route, handler);
  Post(handler)(route, handler, descriptor);
  Req()(route, handler, 0);
  Res({ passthrough: true })(route, handler, 1);
  RequireWorkspacePermission('manage-credentials')(route, handler, descriptor);
}
Controller('test/orgs/:organizationId/workspaces/:workspaceId/audit')(
  AuditTestController,
);

class AuditTestModule {}
Module({
  imports: [AppModule, PostgresModule, WorkspaceAuditModule],
  controllers: [AuditTestController],
})(AuditTestModule);

before(async () => {
  process.env.WEB_ORIGIN = origin;
  app = await createApi({ logger: false }, AuditTestModule);
  const postgres = app.get(PostgresService);
  postgres.findActiveSessionUser = async () => userId;
  postgres.findWorkspaceGrant = async (scope) =>
    scope.organizationId === organizationId
      ? { ...scope, role: 'admin' }
      : null;
  postgres.pool = {
    async query(sql, parameters) {
      inserts.push({ sql, parameters });
    },
    async end() {},
  };
  await app.init();
});

after(async () => {
  if (originalOrigin === undefined) delete process.env.WEB_ORIGIN;
  else process.env.WEB_ORIGIN = originalOrigin;
  await app?.close();
});

test('writes only authorized scope, action, target and request metadata', async () => {
  const response = await request(app.getHttpServer())
    .post(`${path(organizationId)}/rotate`)
    .set('Origin', origin)
    .set('Cookie', cookie)
    .set('X-Request-Id', otherOrg)
    .send({ organizationId: otherOrg, credential: 'fixture-secret' })
    .expect(201);
  assert.notEqual(response.headers['x-request-id'], otherOrg);
  assert.equal(inserts.length, 1);
  assert.match(inserts[0].sql, /VALUES \(\$1, \$2, \$3, \$4, \$5, \$6, \$7\)/);
  assert.deepEqual(inserts[0].parameters, [
    organizationId,
    workspaceId,
    userId,
    'credential.rotated',
    'credential',
    targetId,
    response.headers['x-request-id'],
  ]);
});

test('denies out-of-scope writes and actions unauthorized by the route', async () => {
  const before = inserts.length;
  await request(app.getHttpServer())
    .post(`${path(otherOrg)}/rotate`)
    .set('Origin', origin)
    .set('Cookie', cookie)
    .expect(404);
  await request(app.getHttpServer())
    .post(`${path(organizationId)}/grant`)
    .set('Origin', origin)
    .set('Cookie', cookie)
    .expect(403);
  assert.equal(inserts.length, before);
});
