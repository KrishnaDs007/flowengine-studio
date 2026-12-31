const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { test } = require('node:test');
const { Client } = require('pg');
const request = require('supertest');
const { createApi } = require('../dist/create-api.js');
const {
  admitDraftTestRun,
  captureDraftTestSnapshot,
} = require('../dist/draft-test-admission.js');
const { PostgresService } = require('../dist/postgres.service.js');
const {
  SessionIssuanceService,
} = require('../dist/session-issuance.service.js');

async function verifyCursorPrecision(list, page, id, count = 2) {
  const encode = (timestamp) =>
    Buffer.from(`${timestamp}|${id}`).toString('base64url');
  assert.equal(page.nextCursor, encode('2026-01-01T00:00:00.000000Z'));

  // The stored rows precede this cursor by one microsecond.
  const exact = await list()
    .query({ cursor: encode('2026-01-01T00:00:00.000001Z') })
    .expect(200);
  assert.equal(exact.body.items.length, count);

  const legacy = await list()
    .query({ cursor: encode('2026-01-01T00:00:00.000Z') })
    .expect(200);
  assert.equal(legacy.body.items.length, count - 1);
}

test(
  'grants and revokes workspace memberships with atomic, tenant-scoped audit events',
  { skip: process.env.FLOWENGINE_TEST_POSTGRES !== '1' },
  async (t) => {
    const previousOrigin = process.env.WEB_ORIGIN;
    const origin = 'https://studio.example';
    process.env.WEB_ORIGIN = origin;
    const app = await createApi({ logger: false });
    const database = new Client({ connectionString: process.env.DATABASE_URL });
    const users = [];
    const organizations = [];
    let workspace;
    let otherWorkspace;
    let siblingWorkspace;

    try {
      await app.init();
      await database.connect();
      const id = async (sql, params) =>
        (await database.query(sql, params)).rows[0].id;
      for (let i = 0; i < 3; i++) {
        users.push(await id('INSERT INTO users DEFAULT VALUES RETURNING id'));
      }
      const [admin, target, outsider] = users;
      organizations.push(
        await id(
          "INSERT INTO organizations (name) VALUES ('Membership fixture') RETURNING id",
        ),
      );
      organizations.push(
        await id(
          "INSERT INTO organizations (name) VALUES ('Other tenant') RETURNING id",
        ),
      );
      const [organization, otherOrganization] = organizations;
      workspace = await id(
        "INSERT INTO workspaces (organization_id, name) VALUES ($1, 'Membership fixture') RETURNING id",
        [organization],
      );
      otherWorkspace = await id(
        "INSERT INTO workspaces (organization_id, name) VALUES ($1, 'Second workspace') RETURNING id",
        [otherOrganization],
      );
      await database.query(
        'INSERT INTO organization_memberships (organization_id, user_id) VALUES ($1, $2), ($1, $3), ($4, $5), ($4, $2)',
        [organization, admin, target, otherOrganization, outsider],
      );
      await database.query(
        "INSERT INTO workspace_memberships (organization_id, workspace_id, user_id, role) VALUES ($1, $2, $3, 'admin'), ($4, $5, $3, 'operator')",
        [organization, workspace, admin, otherOrganization, otherWorkspace],
      );
      const session = app.get(SessionIssuanceService);
      const cookie = (await session.issueForVerifiedUser(admin)).split(';')[0];
      const targetCookie = (await session.issueForVerifiedUser(target)).split(
        ';',
      )[0];
      const path = (org) =>
        `/api/v1/organizations/${org}/workspaces/${workspace}/memberships`;
      const post = (org = organization, sessionCookie = cookie) =>
        request(app.getHttpServer())
          .post(path(org))
          .set('Origin', origin)
          .set('Cookie', sessionCookie);
      const remove = (org = organization) =>
        request(app.getHttpServer())
          .delete(`${path(org)}/${target}`)
          .set('Origin', origin)
          .set('Cookie', cookie);
      const grant = { userId: target, role: 'editor' };
      const discovery = (sessionCookie = cookie) =>
        request(app.getHttpServer())
          .get('/api/v1/workspaces')
          .set('Cookie', sessionCookie);
      const organizationList = (sessionCookie = cookie) =>
        request(app.getHttpServer())
          .get('/api/v1/organizations')
          .set('Cookie', sessionCookie);
      await request(app.getHttpServer())
        .get('/api/v1/organizations')
        .expect(401);
      await organizationList().query({ cursor: 'invalid' }).expect(400);
      const firstOrganization = await organizationList()
        .query({ limit: 1 })
        .expect(200)
        .expect('Cache-Control', 'no-store');
      assert.ok(firstOrganization.body.nextCursor);
      const secondOrganization = await organizationList()
        .query({ limit: 1, cursor: firstOrganization.body.nextCursor })
        .expect(200);
      assert.equal(secondOrganization.body.nextCursor, null);
      assert.deepEqual(
        [...firstOrganization.body.items, ...secondOrganization.body.items].map(
          (item) => item.organizationId,
        ),
        [organization, otherOrganization].sort().reverse(),
      );
      const targetOrganizations = await organizationList(targetCookie)
        .set('X-User-Id', admin)
        .expect(200);
      const organizationDetails = (id) =>
        request(app.getHttpServer()).get(`/api/v1/organizations/${id}`);
      const organizationWorkspaces = (id, sessionCookie = targetCookie) =>
        request(app.getHttpServer())
          .get(`/api/v1/organizations/${id}/workspaces`)
          .set('Cookie', sessionCookie);
      await request(app.getHttpServer())
        .get(`/api/v1/organizations/${organization}/workspaces`)
        .expect(401);
      await organizationWorkspaces('invalid').expect(400);
      await organizationWorkspaces(otherOrganization).expect(404);
      await organizationWorkspaces(organization).expect(200, {
        items: [],
        nextCursor: null,
      });
      const scopedAdminWorkspaces = await organizationWorkspaces(
        organization,
        cookie,
      )
        .query({ limit: 1 })
        .expect('Cache-Control', 'no-store')
        .expect(200);
      assert.deepEqual(
        scopedAdminWorkspaces.body.items.map((item) => item.workspaceId),
        [workspace],
      );
      assert.equal(scopedAdminWorkspaces.body.nextCursor, null);
      await organizationDetails(organization).expect(401);
      await organizationDetails('invalid')
        .set('Cookie', targetCookie)
        .expect(400);
      await organizationDetails(organization)
        .set('Cookie', targetCookie)
        .expect('Cache-Control', 'no-store')
        .expect(200, targetOrganizations.body.items[0]);
      await organizationDetails(otherOrganization)
        .set('Cookie', targetCookie)
        .set('X-User-Id', admin)
        .expect(404);
      assert.deepEqual(
        targetOrganizations.body.items.map(
          ({ organizationId, organizationName }) => ({
            organizationId,
            organizationName,
          }),
        ),
        [
          {
            organizationId: organization,
            organizationName: 'Membership fixture',
          },
        ],
      );
      const details = (id, sessionCookie = targetCookie) =>
        request(app.getHttpServer())
          .get(`/api/v1/workspaces/${id}`)
          .set('Cookie', sessionCookie);
      await request(app.getHttpServer())
        .get(`/api/v1/workspaces/${workspace}`)
        .expect(401);
      await details('invalid').expect(400);
      await details(workspace).expect(404);
      await details(otherWorkspace, cookie).expect(200);
      await request(app.getHttpServer()).get('/api/v1/workspaces').expect(401);
      await discovery(targetCookie).expect(200, {
        items: [],
        nextCursor: null,
      });
      const firstWorkspace = await discovery()
        .query({ limit: 1 })
        .expect(200)
        .expect('Cache-Control', 'no-store');
      assert.ok(firstWorkspace.body.nextCursor);
      const secondWorkspace = await discovery()
        .query({ limit: 1, cursor: firstWorkspace.body.nextCursor })
        .expect(200);
      assert.equal(secondWorkspace.body.nextCursor, null);
      assert.deepEqual(
        [...firstWorkspace.body.items, ...secondWorkspace.body.items].map(
          (item) => item.workspaceId,
        ),
        [workspace, otherWorkspace].sort().reverse(),
      );
      const postgres = app.get(PostgresService);
      const events = async () =>
        (
          await database.query(
            `SELECT actor_user_id, action, target_type, target_id, request_id
         FROM audit_events WHERE organization_id = $1 AND workspace_id = $2`,
            [organization, workspace],
          )
        ).rows;

      await post(otherOrganization).send(grant).expect(404);
      await post().send({ userId: outsider, role: 'editor' }).expect(404);
      await post()
        .send({ ...grant, role: 'unknown' })
        .expect(400);
      await request(app.getHttpServer())
        .post(path(organization))
        .set('Cookie', cookie)
        .send(grant)
        .expect(403);
      const failedAudit = t.mock.method(
        postgres,
        'appendWorkspaceAuditEvent',
        async () => {
          throw new Error('Audit write failed');
        },
      );
      try {
        await post().send(grant).expect(500);
      } finally {
        failedAudit.mock.restore();
      }
      const targetScope = {
        organizationId: organization,
        workspaceId: workspace,
        userId: target,
      };
      assert.equal(await postgres.findWorkspaceGrant(targetScope), null);
      assert.deepEqual(await events(), []);

      const granted = await post().send(grant).expect(201, grant);
      const workflowPath = (org, ws) =>
        `/api/v1/organizations/${org}/workspaces/${ws}/workflows`;
      const createWorkflow = (sessionCookie = targetCookie) =>
        request(app.getHttpServer())
          .post(workflowPath(organization, workspace))
          .set('Cookie', sessionCookie);
      await createWorkflow().send({ name: 'Report' }).expect(403);
      await createWorkflow(cookie)
        .set('Origin', origin)
        .send({ name: 'Report' })
        .expect(403);
      await createWorkflow()
        .set('Origin', origin)
        .send({ name: ' ' })
        .expect(400);
      await createWorkflow()
        .set('Origin', origin)
        .send({ name: 'Report', workspaceId: otherWorkspace })
        .expect(400);
      const createdWorkflow = await createWorkflow()
        .set('Origin', origin)
        .send({ name: ' Daily report ' })
        .expect(201);
      const draft = {
        workflowId: createdWorkflow.body.workflowId,
        name: 'Daily report',
        revision: 1,
        graph: { nodes: [], edges: [] },
      };
      assert.deepEqual(createdWorkflow.body, draft);
      const workflowList = (
        org = organization,
        ws = workspace,
        sessionCookie = targetCookie,
      ) =>
        request(app.getHttpServer())
          .get(workflowPath(org, ws))
          .set('Cookie', sessionCookie);
      const secondWorkflow = await createWorkflow()
        .set('Origin', origin)
        .send({ name: 'Other report' })
        .expect(201);
      await database.query(
        "UPDATE workflows SET created_at = '2026-01-01T00:00:00Z' WHERE organization_id = $1 AND workspace_id = $2",
        [organization, workspace],
      );
      await workflowList(organization, workspace, cookie).expect(403);
      await workflowList().query({ cursor: 'invalid' }).expect(400);
      const firstWorkflowPage = await workflowList()
        .query({ limit: 1 })
        .expect('Cache-Control', 'no-store')
        .expect(200);
      assert.ok(firstWorkflowPage.body.nextCursor);
      const secondWorkflowPage = await workflowList()
        .query({ cursor: firstWorkflowPage.body.nextCursor })
        .expect(200);
      assert.equal(secondWorkflowPage.body.nextCursor, null);
      const listedWorkflows = [
        ...firstWorkflowPage.body.items,
        ...secondWorkflowPage.body.items,
      ];
      assert.deepEqual(
        listedWorkflows.map(({ workflowId }) => workflowId),
        [draft.workflowId, secondWorkflow.body.workflowId].sort().reverse(),
      );
      assert.ok(
        listedWorkflows.every(
          ({ revision, createdAt }) =>
            revision === 1 && createdAt === '2026-01-01T00:00:00.000000Z',
        ),
      );
      const readDraft = (org, ws, workflowId, sessionCookie) =>
        request(app.getHttpServer())
          .get(`${workflowPath(org, ws)}/${workflowId}/draft`)
          .set('Cookie', sessionCookie);
      await readDraft(organization, workspace, draft.workflowId, targetCookie)
        .expect('Cache-Control', 'no-store')
        .expect(200, draft);
      await readDraft(
        organization,
        workspace,
        randomUUID(),
        targetCookie,
      ).expect(404);
      await readDraft(organization, workspace, 'invalid', targetCookie).expect(
        400,
      );
      const saveDraft = (ws = workspace, sessionCookie = targetCookie) =>
        request(app.getHttpServer())
          .put(`${workflowPath(organization, ws)}/${draft.workflowId}/draft`)
          .set('Cookie', sessionCookie);
      const originalSave = { expectedRevision: 1, graph: draft.graph };
      await saveDraft().send(originalSave).expect(403);
      await saveDraft(workspace, cookie)
        .set('Origin', origin)
        .send(originalSave)
        .expect(403);
      await saveDraft()
        .set('Origin', origin)
        .send({ ...originalSave, expectedRevision: 0 })
        .expect(400);
      await saveDraft()
        .set('Origin', origin)
        .send({ ...originalSave, graph: { nodes: [] } })
        .expect(400);
      for (const graph of [
        { nodes: Array(101).fill(null), edges: [] },
        { nodes: [], edges: Array(501).fill(null) },
        { ...draft.graph, label: 'é'.repeat(32 * 1024) },
      ]) {
        await saveDraft()
          .set('Origin', origin)
          .send({ expectedRevision: 1, graph })
          .expect(413);
      }
      await readDraft(
        organization,
        workspace,
        draft.workflowId,
        targetCookie,
      ).expect(200, draft);
      const manualTrigger = (id) => ({
        id,
        type: 'trigger.manual',
        contractVersion: 1,
        config: {},
      });
      const candidates = ['first', 'second'].map((id) => ({
        nodes: [
          manualTrigger(id),
          {
            id: 'result',
            type: 'output.result',
            contractVersion: 1,
            config: {},
          },
        ],
        edges: [
          {
            id: 'link',
            sourceNodeId: id,
            targetNodeId: 'result',
            sourcePortId: 'payload',
            targetPortId: 'value',
          },
        ],
      }));
      const saves = await Promise.all(
        candidates.map((graph) =>
          saveDraft()
            .set('Origin', origin)
            .send({ expectedRevision: 1, graph }),
        ),
      );
      assert.deepEqual(
        saves.map((response) => response.status).sort(),
        [200, 409],
      );
      const winner = saves.findIndex((response) => response.status === 200);
      const savedDraft = { ...draft, revision: 2, graph: candidates[winner] };
      assert.deepEqual(saves[winner].body, { ...savedDraft, diagnostics: [] });
      assert.equal(saves[winner].headers['cache-control'], 'no-store');
      await readDraft(
        organization,
        workspace,
        draft.workflowId,
        targetCookie,
      ).expect(200, savedDraft);
      const captureSnapshot = (scope, expectedRevision) =>
        postgres.withTransaction((transaction) =>
          captureDraftTestSnapshot(
            transaction,
            scope,
            draft.workflowId,
            expectedRevision,
          ),
        );
      await assert.rejects(captureSnapshot(targetScope, 1), { status: 409 });
      await assert.rejects(
        captureSnapshot({ ...targetScope, userId: admin }, 2),
        { status: 403 },
      );
      let rolledBackSnapshot;
      await assert.rejects(
        postgres.withTransaction(async (transaction) => {
          rolledBackSnapshot = await captureDraftTestSnapshot(
            transaction,
            targetScope,
            draft.workflowId,
            2,
          );
          throw new Error('Admission failed');
        }),
        /Admission failed/,
      );
      const snapshot = await captureSnapshot(targetScope, 2);
      assert.equal(snapshot.sourceDraftRevision, 2);
      const snapshots = () =>
        database.query(
          'SELECT id, graph FROM workflow_draft_snapshots WHERE organization_id = $1 AND workspace_id = $2 AND workflow_id = $3 ORDER BY id',
          [organization, workspace, draft.workflowId],
        );
      const expectedSnapshots = [
        { id: snapshot.snapshotId, graph: savedDraft.graph },
      ];
      assert.notEqual(snapshot.snapshotId, rolledBackSnapshot.snapshotId);
      assert.deepEqual((await snapshots()).rows, expectedSnapshots);
      const runRecords = () =>
        database.query(
          'SELECT id, snapshot_id, requested_by_id FROM workflow_draft_test_runs WHERE organization_id = $1 AND workspace_id = $2 AND workflow_id = $3',
          [organization, workspace, draft.workflowId],
        );
      const failingAdmission = {
        withTransaction: (work) =>
          postgres.withTransaction(async (transaction) => {
            await work(transaction);
            throw new Error('Run admission failed');
          }),
      };
      const dispatchRecords = () =>
        database.query(
          `SELECT dispatch.run_id, dispatch.dispatched_at
           FROM workflow_draft_test_dispatches AS dispatch
           JOIN workflow_draft_test_runs AS run ON run.id = dispatch.run_id
           WHERE run.organization_id = $1 AND run.workspace_id = $2 AND run.workflow_id = $3`,
          [organization, workspace, draft.workflowId],
        );
      const admissionKey = 'draft-test-fixture';
      const admissionRequest = (ws = workspace, sessionCookie = targetCookie) =>
        request(app.getHttpServer())
          .post(
            `${workflowPath(organization, ws)}/${draft.workflowId}/draft-test-runs`,
          )
          .set('Cookie', sessionCookie);
      const validAdmissionRequest = (ws, sessionCookie) =>
        admissionRequest(ws, sessionCookie)
          .set('Origin', origin)
          .set('Idempotency-Key', admissionKey);
      await assert.rejects(
        admitDraftTestRun(
          failingAdmission,
          targetScope,
          draft.workflowId,
          2,
          admissionKey,
        ),
        /Run admission failed/,
      );
      assert.deepEqual((await runRecords()).rows, []);
      assert.deepEqual((await dispatchRecords()).rows, []);
      assert.deepEqual((await snapshots()).rows, expectedSnapshots);
      await admissionRequest()
        .set('Idempotency-Key', admissionKey)
        .send({ expectedRevision: 2 })
        .expect(403);
      await validAdmissionRequest(workspace, cookie)
        .send({ expectedRevision: 2 })
        .expect(403);
      await admissionRequest()
        .set('Origin', origin)
        .send({ expectedRevision: 2 })
        .expect(400);
      await admissionRequest()
        .set('Origin', origin)
        .set('Idempotency-Key', [admissionKey, 'other-key'])
        .send({ expectedRevision: 2 })
        .expect(400);
      await validAdmissionRequest().send({ expectedRevision: 0 }).expect(400);
      const [admission, replay] = await Promise.all([
        validAdmissionRequest()
          .send({ expectedRevision: 2 })
          .expect('Cache-Control', 'no-store')
          .expect(201),
        validAdmissionRequest().send({ expectedRevision: 2 }).expect(201),
      ]);
      const run = await admitDraftTestRun(
        postgres,
        targetScope,
        draft.workflowId,
        2,
        admissionKey,
      );
      assert.deepEqual(admission.body, {
        runId: run.runId,
        sourceDraftRevision: 2,
      });
      assert.deepEqual(replay.body, admission.body);
      const statusPath = (ws, workflowId, runId) =>
        `${workflowPath(organization, ws)}/${workflowId}/draft-test-runs/${runId}`;
      const runStatus = (
        ws = workspace,
        workflowId = draft.workflowId,
        runId = run.runId,
        sessionCookie = targetCookie,
      ) =>
        request(app.getHttpServer())
          .get(statusPath(ws, workflowId, runId))
          .set('Cookie', sessionCookie);
      const stepHistory = (ws = workspace, sessionCookie = targetCookie) =>
        request(app.getHttpServer())
          .get(`${statusPath(ws, draft.workflowId, run.runId)}/steps`)
          .set('Cookie', sessionCookie);
      await stepHistory()
        .expect('Cache-Control', 'no-store')
        .expect(200, { items: [] });
      const admitted = await runStatus()
        .expect('Cache-Control', 'no-store')
        .expect(200);
      assert.match(admitted.body.admittedAt, /^\d{4}-\d\d-\d\dT.*\.\d{6}Z$/);
      assert.deepEqual(admitted.body, {
        runId: run.runId,
        workflowId: draft.workflowId,
        sourceDraftRevision: 2,
        admittedAt: admitted.body.admittedAt,
        status: 'admitted',
        startedAt: null,
        finishedAt: null,
        failureCode: null,
      });
      await request(app.getHttpServer())
        .get(statusPath(workspace, draft.workflowId, run.runId))
        .expect(401);
      await runStatus(workspace, draft.workflowId, run.runId, cookie).expect(
        403,
      );
      await runStatus(workspace, draft.workflowId, 'invalid').expect(400);
      await runStatus(workspace, draft.workflowId, randomUUID()).expect(404);
      await runStatus(workspace, secondWorkflow.body.workflowId).expect(404);
      await validAdmissionRequest().send({ expectedRevision: 1 }).expect(409);
      await assert.rejects(
        admitDraftTestRun(
          postgres,
          targetScope,
          draft.workflowId,
          1,
          admissionKey,
        ),
        { status: 409 },
      );
      await assert.rejects(
        admitDraftTestRun(
          postgres,
          { ...targetScope, userId: admin },
          draft.workflowId,
          2,
          admissionKey,
        ),
        { status: 403 },
      );
      await assert.rejects(
        admitDraftTestRun(
          postgres,
          targetScope,
          draft.workflowId,
          2,
          'bad key',
        ),
        { status: 400 },
      );
      const changeDraftRevision = (revision) =>
        database.query(
          'UPDATE workflow_drafts SET revision = $4 WHERE organization_id = $1 AND workspace_id = $2 AND workflow_id = $3',
          [organization, workspace, draft.workflowId, revision],
        );
      await changeDraftRevision(3);
      try {
        await runStatus().expect(200, admitted.body);
        assert.deepEqual(
          await admitDraftTestRun(
            postgres,
            targetScope,
            draft.workflowId,
            2,
            admissionKey,
          ),
          run,
        );
        await assert.rejects(
          admitDraftTestRun(
            postgres,
            targetScope,
            draft.workflowId,
            3,
            admissionKey,
          ),
          { status: 409 },
        );
      } finally {
        await changeDraftRevision(2);
      }
      assert.equal(run.sourceDraftRevision, 2);
      assert.deepEqual((await runRecords()).rows, [
        { id: run.runId, snapshot_id: run.snapshotId, requested_by_id: target },
      ]);
      assert.deepEqual((await dispatchRecords()).rows, [
        { run_id: run.runId, dispatched_at: null },
      ]);
      expectedSnapshots.push({ id: run.snapshotId, graph: savedDraft.graph });
      const transitionRun = (runId, next, scope = targetScope) =>
        postgres.transitionDraftTestRun(scope, draft.workflowId, runId, next);
      assert.equal(
        await transitionRun(run.runId, { status: 'succeeded' }),
        false,
      );
      assert.equal(
        await transitionRun(
          run.runId,
          { status: 'running' },
          {
            organizationId: otherOrganization,
            workspaceId: otherWorkspace,
          },
        ),
        false,
      );
      const starts = await Promise.all([
        transitionRun(run.runId, { status: 'running' }),
        transitionRun(run.runId, { status: 'running' }),
      ]);
      assert.deepEqual(starts.sort(), [false, true]);
      const running = await runStatus().expect(200);
      assert.equal(running.body.status, 'running');
      assert.ok(running.body.startedAt >= admitted.body.admittedAt);
      assert.equal(running.body.finishedAt, null);
      assert.equal(
        await transitionRun(run.runId, { status: 'succeeded' }),
        true,
      );
      assert.equal(
        await transitionRun(run.runId, {
          status: 'failed',
          failureCode: 'NODE_FAILED',
        }),
        false,
      );
      const succeeded = await runStatus().expect(200);
      assert.equal(succeeded.body.status, 'succeeded');
      assert.ok(succeeded.body.finishedAt >= running.body.startedAt);
      assert.equal(succeeded.body.startedAt, running.body.startedAt);
      assert.equal(succeeded.body.failureCode, null);
      await database.query(
        `INSERT INTO workflow_draft_test_steps (run_id, position, node_id, node_type, contract_version, completed_at)
         VALUES ($1, 2, 'end', 'output.result', 1, $2), ($1, 1, 'start', 'trigger.manual', 1, $2)`,
        [run.runId, succeeded.body.finishedAt],
      );
      await stepHistory().expect(200, {
        items: [
          {
            position: 1,
            nodeId: 'start',
            nodeType: 'trigger.manual',
            contractVersion: 1,
            completedAt: succeeded.body.finishedAt,
          },
          {
            position: 2,
            nodeId: 'end',
            nodeType: 'output.result',
            contractVersion: 1,
            completedAt: succeeded.body.finishedAt,
          },
        ],
      });
      const failedRun = await admitDraftTestRun(
        postgres,
        targetScope,
        draft.workflowId,
        2,
        'failure-status-fixture',
      );
      expectedSnapshots.push({
        id: failedRun.snapshotId,
        graph: savedDraft.graph,
      });
      assert.equal(
        await transitionRun(failedRun.runId, { status: 'running' }),
        true,
      );
      assert.equal(
        await transitionRun(failedRun.runId, {
          status: 'failed',
          failureCode: 'NODE_FAILED',
        }),
        true,
      );
      const failure = await runStatus(
        workspace,
        draft.workflowId,
        failedRun.runId,
      ).expect(200);
      assert.equal(failure.body.status, 'failed');
      assert.equal(failure.body.failureCode, 'NODE_FAILED');
      assert.ok(failure.body.finishedAt >= failure.body.startedAt);
      expectedSnapshots.sort((left, right) => left.id.localeCompare(right.id));
      assert.deepEqual((await snapshots()).rows, expectedSnapshots);
      const visible = await discovery(targetCookie)
        .set('X-User-Id', admin)
        .expect(200);
      await organizationWorkspaces(organization).expect(200, visible.body);
      await details(workspace)
        .expect('Cache-Control', 'no-store')
        .expect(200, {
          ...visible.body.items[0],
          permissions: ['read-workflows', 'edit-draft', 'test-draft'],
        });
      const adminDetails = await details(workspace, cookie).expect(200);
      assert.deepEqual(adminDetails.body.permissions, [
        'manage-memberships',
        'manage-credentials',
        'read-audit',
      ]);
      await details(otherWorkspace).set('X-User-Id', admin).expect(404);
      assert.deepEqual(
        visible.body.items.map(({ workspaceId, role }) => ({
          workspaceId,
          role,
        })),
        [{ workspaceId: workspace, role: 'editor' }],
      );
      assert.equal(
        (await postgres.findWorkspaceGrant(targetScope)).role,
        'editor',
      );
      await post().send(grant).expect(409);
      await post(organization, targetCookie).send(grant).expect(403);
      const roster = (org = organization, sessionCookie = cookie) =>
        request(app.getHttpServer())
          .get(path(org))
          .set('Cookie', sessionCookie);
      await roster(organization, targetCookie).expect(403);
      await roster(otherOrganization).expect(404);
      await roster().query({ limit: 0 }).expect(400);
      await roster().query({ cursor: 'invalid' }).expect(400);
      await database.query(
        "UPDATE workspace_memberships SET created_at = '2026-01-01T00:00:00Z' WHERE organization_id = $1 AND workspace_id = $2",
        [organization, workspace],
      );
      const firstMember = await roster()
        .query({ limit: 1 })
        .expect(200)
        .expect('Cache-Control', 'no-store');
      assert.ok(firstMember.body.nextCursor);
      await verifyCursorPrecision(
        roster,
        firstMember.body,
        firstMember.body.items[0].userId,
      );
      const secondMember = await roster()
        .query({ limit: 1, cursor: firstMember.body.nextCursor })
        .expect(200);
      assert.equal(secondMember.body.nextCursor, null);
      assert.deepEqual(
        [...firstMember.body.items, ...secondMember.body.items].map(
          (item) => item.userId,
        ),
        [admin, target].sort().reverse(),
      );
      const history = (org = organization, sessionCookie = cookie) =>
        request(app.getHttpServer())
          .get(`${path(org).replace(/memberships$/, 'audit-events')}`)
          .set('Cookie', sessionCookie);
      await history(organization, targetCookie).expect(403);
      await history(otherOrganization).expect(404);
      const eventPath = (eventId) =>
        `${path(organization).replace(/memberships$/, 'audit-events')}/${eventId}`;
      const eventDetails = (eventId, sessionCookie = cookie) =>
        request(app.getHttpServer())
          .get(eventPath(eventId))
          .set('Cookie', sessionCookie);
      const ownHistory = await history().expect(200);
      const existingEvent = ownHistory.body.items[0];
      assert.equal(existingEvent.previousRole, null);
      assert.equal(existingEvent.newRole, null);
      await request(app.getHttpServer())
        .get(eventPath(existingEvent.id))
        .expect(401);
      await eventDetails(existingEvent.id, targetCookie).expect(403);
      await eventDetails('invalid').expect(400);
      await eventDetails(existingEvent.id)
        .expect('Cache-Control', 'no-store')
        .expect(200, existingEvent);
      const foreignEvent = await id(
        `INSERT INTO audit_events (organization_id, workspace_id, actor_user_id, action, target_type, target_id, request_id)
         VALUES ($1, $2, $3, 'membership.granted', 'user', $3, gen_random_uuid()) RETURNING id`,
        [otherOrganization, otherWorkspace, admin],
      );
      await eventDetails(foreignEvent).expect(404);
      await remove(otherOrganization).expect(404);
      const failedRevocationAudit = t.mock.method(
        postgres,
        'appendWorkspaceAuditEvent',
        async () => {
          throw new Error('Audit write failed');
        },
      );
      try {
        await remove().expect(500);
      } finally {
        failedRevocationAudit.mock.restore();
      }
      assert.equal(
        (await postgres.findWorkspaceGrant(targetScope)).role,
        'editor',
      );
      const changeRole = (
        org = organization,
        sessionCookie = cookie,
        user = target,
      ) =>
        request(app.getHttpServer())
          .patch(`${path(org)}/${user}`)
          .set('Origin', origin)
          .set('Cookie', sessionCookie);
      await changeRole(otherOrganization)
        .send({ role: 'operator' })
        .expect(404);
      await changeRole(organization, targetCookie)
        .send({ role: 'admin' })
        .expect(403);
      await changeRole(organization, cookie, outsider)
        .send({ role: 'operator' })
        .expect(404);
      await changeRole().send({ role: 'editor' }).expect(409);
      await changeRole(organization, cookie, admin)
        .send({ role: 'editor' })
        .expect(409);
      await request(app.getHttpServer())
        .delete(`${path(organization)}/${admin}`)
        .set('Origin', origin)
        .set('Cookie', cookie)
        .expect(409);
      const failedRoleAudit = t.mock.method(
        postgres,
        'appendWorkspaceAuditEvent',
        async () => {
          throw new Error('Audit write failed');
        },
      );
      try {
        await changeRole().send({ role: 'operator' }).expect(500);
      } finally {
        failedRoleAudit.mock.restore();
      }
      assert.equal(
        (await postgres.findWorkspaceGrant(targetScope)).role,
        'editor',
      );
      const changedRole = await changeRole()
        .send({ role: 'operator' })
        .expect(200, { userId: target, role: 'operator' });
      const changedEvents = await history()
        .query({ action: 'membership.role_changed' })
        .expect(200);
      const transition = changedEvents.body.items[0];
      assert.equal(transition.previousRole, 'editor');
      assert.equal(transition.newRole, 'operator');
      await eventDetails(transition.id).expect(200, transition);
      await assert.rejects(
        database.query(
          `INSERT INTO audit_events (organization_id, workspace_id, actor_user_id, action, target_type, target_id, request_id)
           VALUES ($1, $2, $3, 'membership.role_changed', 'user', $4, gen_random_uuid())`,
          [organization, workspace, admin, target],
        ),
        { code: '23514' },
      );
      const updatedDetails = await details(workspace).expect(200);
      assert.equal(updatedDetails.body.role, 'operator');
      await runStatus().expect(403);
      await workflowList().expect(200);
      const validation = (ws, sessionCookie = targetCookie) =>
        request(app.getHttpServer())
          .get(
            `${workflowPath(organization, ws)}/${draft.workflowId}/draft/validation`,
          )
          .set('Cookie', sessionCookie);
      await validation(workspace)
        .expect('Cache-Control', 'no-store')
        .expect(200, {
          workflowId: draft.workflowId,
          revision: 2,
          publishable: true,
          diagnostics: [],
        });
      await validation(workspace, cookie).expect(403);
      const publishDraft = (
        org = organization,
        ws = workspace,
        sessionCookie = targetCookie,
      ) =>
        request(app.getHttpServer())
          .post(`${workflowPath(org, ws)}/${draft.workflowId}/versions`)
          .set('Cookie', sessionCookie)
          .set('Origin', origin);
      await publishDraft(organization, workspace, cookie)
        .send({ expectedRevision: 2 })
        .expect(403);
      // Keep immutable version fixtures inside a transaction that is rolled back.
      await database.query('BEGIN');
      const publishTransaction = t.mock.method(
        postgres,
        'withTransaction',
        async (work) => {
          await database.query('SAVEPOINT publish_request');
          try {
            const result = await work(database);
            await database.query('RELEASE SAVEPOINT publish_request');
            return result;
          } catch (error) {
            await database.query('ROLLBACK TO SAVEPOINT publish_request');
            await database.query('RELEASE SAVEPOINT publish_request');
            throw error;
          }
        },
      );
      try {
        await publishDraft(otherOrganization, otherWorkspace, cookie)
          .send({ expectedRevision: 2 })
          .expect(404);
        await publishDraft().send({ expectedRevision: 1 }).expect(409);
        const version = await publishDraft()
          .send({ expectedRevision: 2 })
          .expect(201);
        assert.equal(version.body.number, 1);
        assert.equal(version.body.sourceDraftRevision, 2);
        const snapshot = await database.query(
          'SELECT graph FROM workflow_versions WHERE organization_id = $1 AND workspace_id = $2 AND id = $3',
          [organization, workspace, version.body.versionId],
        );
        assert.deepEqual(snapshot.rows, [{ graph: savedDraft.graph }]);
        const versionRead = (
          org,
          ws,
          workflowId,
          versionId,
          sessionCookie = targetCookie,
        ) =>
          request(app.getHttpServer())
            .get(`${workflowPath(org, ws)}/${workflowId}/versions/${versionId}`)
            .set('Cookie', sessionCookie);
        // Use the fixture connection so reads can see the rollback-only version.
        const versionConnection = t.mock.method(
          postgres,
          'getPool',
          () => database,
        );
        try {
          const published = await versionRead(
            organization,
            workspace,
            draft.workflowId,
            version.body.versionId,
          )
            .expect('Cache-Control', 'no-store')
            .expect(200);
          assert.match(
            published.body.publishedAt,
            /^\d{4}-\d\d-\d\dT.*\.\d{6}Z$/,
          );
          assert.deepEqual(published.body, {
            ...version.body,
            workflowId: draft.workflowId,
            graph: savedDraft.graph,
            publishedAt: published.body.publishedAt,
          });
          await versionRead(
            organization,
            workspace,
            secondWorkflow.body.workflowId,
            version.body.versionId,
          ).expect(404);
          await versionRead(
            otherOrganization,
            otherWorkspace,
            draft.workflowId,
            version.body.versionId,
            cookie,
          ).expect(404);
          await versionRead(
            organization,
            workspace,
            draft.workflowId,
            version.body.versionId,
            cookie,
          ).expect(403);
          await versionRead(
            organization,
            workspace,
            draft.workflowId,
            'invalid',
          ).expect(400);
        } finally {
          versionConnection.mock.restore();
        }
        const audit = await database.query(
          'SELECT actor_user_id, target_id, request_id FROM audit_events WHERE organization_id = $1 AND workspace_id = $2 AND action = $3',
          [organization, workspace, 'workflow.published'],
        );
        assert.deepEqual(audit.rows, [
          {
            actor_user_id: target,
            target_id: draft.workflowId,
            request_id: version.headers['x-request-id'],
          },
        ]);
        const failedAudit = t.mock.method(
          postgres,
          'appendWorkspaceAuditEvent',
          async () => {
            throw new Error('Audit write failed');
          },
        );
        try {
          await publishDraft().send({ expectedRevision: 2 }).expect(500);
        } finally {
          failedAudit.mock.restore();
        }
        const nextVersion = await publishDraft()
          .send({ expectedRevision: 2 })
          .expect(201);
        assert.equal(nextVersion.body.number, 2);
        const versionHistory = (
          org = organization,
          ws = workspace,
          workflowId = draft.workflowId,
          sessionCookie = targetCookie,
        ) =>
          request(app.getHttpServer())
            .get(`${workflowPath(org, ws)}/${workflowId}/versions`)
            .set('Cookie', sessionCookie);
        const historyConnection = t.mock.method(
          postgres,
          'getPool',
          () => database,
        );
        try {
          const firstVersionPage = await versionHistory()
            .query({ limit: 1 })
            .expect('Cache-Control', 'no-store')
            .expect(200);
          assert.equal(firstVersionPage.body.nextCursor, '2');
          const secondVersionPage = await versionHistory()
            .query({ cursor: '2' })
            .expect(200);
          assert.equal(secondVersionPage.body.nextCursor, null);
          const items = [
            ...firstVersionPage.body.items,
            ...secondVersionPage.body.items,
          ];
          assert.deepEqual(
            items.map(({ versionId, number }) => ({ versionId, number })),
            [
              { versionId: nextVersion.body.versionId, number: 2 },
              { versionId: version.body.versionId, number: 1 },
            ],
          );
          assert.ok(
            items.every(
              (item) =>
                !Object.hasOwn(item, 'graph') && item.sourceDraftRevision === 2,
            ),
          );
          await versionHistory()
            .query({ cursor: '1' })
            .expect(200, { items: [], nextCursor: null });
          await versionHistory().query({ cursor: '2147483648' }).expect(400);
          await versionHistory(
            organization,
            workspace,
            secondWorkflow.body.workflowId,
          ).expect(200, { items: [], nextCursor: null });
          await versionHistory(
            otherOrganization,
            otherWorkspace,
            draft.workflowId,
            cookie,
          ).expect(404);
        } finally {
          historyConnection.mock.restore();
        }
        await database.query(
          'UPDATE workflow_drafts SET graph = $2::jsonb WHERE workflow_id = $1',
          [
            draft.workflowId,
            JSON.stringify({
              ...savedDraft.graph,
              label: 'é'.repeat(32 * 1024),
            }),
          ],
        );
        await publishDraft().send({ expectedRevision: 2 }).expect(422);
        await database.query(
          'UPDATE workflow_drafts SET graph = \'{"nodes":[],"edges":[]}\' WHERE workflow_id = $1',
          [draft.workflowId],
        );
        await publishDraft().send({ expectedRevision: 2 }).expect(422);
        for (const edges of [
          [],
          [{ ...savedDraft.graph.edges[0], sourcePortId: 'requestId' }],
        ]) {
          await database.query(
            'UPDATE workflow_drafts SET graph = $2::jsonb WHERE workflow_id = $1',
            [draft.workflowId, JSON.stringify({ ...savedDraft.graph, edges })],
          );
          await publishDraft().send({ expectedRevision: 2 }).expect(422);
        }
        await database.query(
          'UPDATE workflow_drafts SET graph = $2::jsonb WHERE workflow_id = $1',
          [
            draft.workflowId,
            JSON.stringify({
              nodes: [{ ...manualTrigger('start'), contractVersion: 2 }],
              edges: [],
            }),
          ],
        );
        await publishDraft().send({ expectedRevision: 2 }).expect(422);
      } finally {
        publishTransaction.mock.restore();
        await database.query('ROLLBACK');
      }
      assert.deepEqual(updatedDetails.body.permissions, [
        'read-workflows',
        'publish-workflow',
        'read-runs',
        'cancel-run',
      ]);
      assert.equal(
        (await postgres.findWorkspaceGrant(targetScope)).role,
        'operator',
      );
      const revoked = await remove().expect(204);
      await runStatus().expect(404);
      await stepHistory().expect(404);
      await history(organization, targetCookie).expect(404);
      await eventDetails(existingEvent.id, targetCookie).expect(404);
      await organizationWorkspaces(organization).expect(200, {
        items: [],
        nextCursor: null,
      });
      await details(workspace).expect(404);
      await discovery(targetCookie).expect(200, {
        items: [],
        nextCursor: null,
      });
      assert.equal(await postgres.findWorkspaceGrant(targetScope), null);
      await remove().expect(404);
      const remaining = await roster().expect(200);
      assert.deepEqual(
        remaining.body.items.map(({ userId, role }) => ({ userId, role })),
        [{ userId: admin, role: 'admin' }],
      );

      const expectedEvent = (action, res) => ({
        actor_user_id: admin,
        action,
        target_type: 'user',
        target_id: target,
        request_id: res.headers['x-request-id'],
      });
      assert.deepEqual(
        (await events()).sort((a, b) => a.action.localeCompare(b.action)),
        [
          expectedEvent('membership.granted', granted),
          expectedEvent('membership.revoked', revoked),
          expectedEvent('membership.role_changed', changedRole),
        ],
      );

      await database.query(
        "UPDATE audit_events SET created_at = '2026-01-01T00:00:00Z' WHERE organization_id = $1 AND workspace_id = $2",
        [organization, workspace],
      );
      const first = await history()
        .query({ limit: 1 })
        .expect(200)
        .expect('Cache-Control', 'no-store');
      assert.equal(first.body.items.length, 1);
      assert.ok(first.body.nextCursor);
      await verifyCursorPrecision(
        history,
        first.body,
        first.body.items[0].id,
        3,
      );
      const window = {
        from: '2026-01-01T00:00:00Z',
        before: '2026-01-01T00:00:00.000001Z',
        actorUserId: admin,
      };
      const firstInWindow = await history()
        .query({ ...window, limit: 1 })
        .expect(200);
      assert.deepEqual(firstInWindow.body, first.body);
      const restInWindow = await history()
        .query({ ...window, cursor: firstInWindow.body.nextCursor })
        .expect(200);
      assert.equal(restInWindow.body.items.length, 2);
      assert.equal(restInWindow.body.nextCursor, null);
      for (const bounds of [{ from: window.before }, { before: window.from }]) {
        await history()
          .query(bounds)
          .expect(200, { items: [], nextCursor: null });
      }
      for (const bounds of [
        { from: window.before, before: window.from },
        { from: window.from, before: '2026-01-01T00:00:00.0Z' },
        { from: [window.from, window.before] },
        { from: '2026-02-30T00:00:00Z' },
        { before: '' },
      ]) {
        await history().query(bounds).expect(400);
      }
      const second = await history()
        .query({ limit: 2, cursor: first.body.nextCursor })
        .expect(200);
      assert.equal(second.body.items.length, 2);
      assert.equal(second.body.nextCursor, null);
      assert.ok(first.body.items[0].id > second.body.items[0].id);
      assert.deepEqual(
        [...first.body.items, ...second.body.items]
          .map((event) => event.requestId)
          .sort(),
        [
          granted.headers['x-request-id'],
          revoked.headers['x-request-id'],
          changedRole.headers['x-request-id'],
        ].sort(),
      );
      await history().query({ cursor: 'invalid' }).expect(400);
      await history().query({ limit: 101 }).expect(400);
      await history().query({ action: 'unknown' }).expect(400);
      await history()
        .query({ action: ['membership.granted', 'membership.revoked'] })
        .expect(400);
      await history(otherOrganization)
        .query({ action: 'membership.granted' })
        .expect(404);
      const onlyRevoked = await history()
        .query({ action: 'membership.revoked' })
        .expect(200);
      assert.deepEqual(
        onlyRevoked.body.items.map((event) => event.requestId),
        [revoked.headers['x-request-id']],
      );
      await organizationList(targetCookie).expect(
        200,
        targetOrganizations.body,
      );
      await database.query(
        'DELETE FROM organization_memberships WHERE organization_id = $1 AND user_id = $2',
        [organization, target],
      );
      await organizationList(targetCookie).expect(200, {
        items: [],
        nextCursor: null,
      });
      await organizationDetails(organization)
        .set('Cookie', targetCookie)
        .expect(404);
      await organizationWorkspaces(organization).expect(404);

      await database.query(
        'INSERT INTO organization_memberships (organization_id, user_id) VALUES ($1, $2)',
        [organization, target],
      );
      await post().send({ userId: target, role: 'admin' }).expect(201);
      const auditPage = await history(organization, targetCookie)
        .query({ limit: 1 })
        .expect(200);
      assert.ok(auditPage.body.nextCursor);
      const auditedEvent = auditPage.body.items[0];
      await eventDetails(auditedEvent.id, targetCookie).expect(
        200,
        auditedEvent,
      );
      const results = await Promise.all([
        changeRole(organization, cookie, admin).send({ role: 'editor' }),
        changeRole(organization, targetCookie, target).send({ role: 'editor' }),
      ]);
      assert.deepEqual(
        results.map((response) => response.status).sort(),
        [200, 409],
      );
      const { rows: admins } = await database.query(
        "SELECT user_id FROM workspace_memberships WHERE organization_id = $1 AND workspace_id = $2 AND role = 'admin'",
        [organization, workspace],
      );
      assert.equal(admins.length, 1);
      const adminCookie = admins[0].user_id === admin ? cookie : targetCookie;
      const demotedCookie = admins[0].user_id === admin ? targetCookie : cookie;
      await history(organization, demotedCookie)
        .query({ cursor: auditPage.body.nextCursor })
        .expect(403);
      await eventDetails(auditedEvent.id, demotedCookie).expect(403);
      const actorHistory = () => history(organization, adminCookie);
      await actorHistory()
        .query({ cursor: auditPage.body.nextCursor })
        .expect(200);
      await eventDetails(auditedEvent.id, adminCookie).expect(
        200,
        auditedEvent,
      );
      const auditRequestId = randomUUID();
      const actorEventId = await id(
        `INSERT INTO audit_events (organization_id, workspace_id, actor_user_id, action, target_type, target_id, request_id)
         VALUES ($1, $2, $3, 'credential.created', 'credential', gen_random_uuid(), $4) RETURNING id`,
        [organization, workspace, target, auditRequestId],
      );
      const byRequest = await actorHistory()
        .query({
          requestId: auditRequestId,
          actorUserId: target,
          action: 'credential.created',
        })
        .expect(200);
      assert.deepEqual(
        byRequest.body.items.map((event) => event.id),
        [actorEventId],
      );
      await actorHistory()
        .query({ requestId: auditRequestId, actorUserId: admin })
        .expect(200, { items: [], nextCursor: null });
      await actorHistory().query({ requestId: '' }).expect(400);
      await actorHistory()
        .query({ requestId: [auditRequestId, randomUUID()] })
        .expect(400);
      await history(otherOrganization, adminCookie)
        .query({ requestId: auditRequestId })
        .expect(404);
      const byTarget = await actorHistory()
        .query({ actorUserId: target })
        .expect(200);
      assert.ok(byTarget.body.items.length > 0);
      assert.ok(
        byTarget.body.items.every((event) => event.actorUserId === target),
      );
      const combined = await actorHistory()
        .query({ actorUserId: target, action: 'credential.created' })
        .expect(200);
      assert.deepEqual(
        combined.body.items.map((event) => event.id),
        [actorEventId],
      );
      const adminGrantQuery = {
        actorUserId: admin,
        action: 'membership.granted',
        limit: 1,
      };
      const firstGrant = await actorHistory()
        .query(adminGrantQuery)
        .expect(200);
      assert.ok(firstGrant.body.nextCursor);
      const secondGrant = await actorHistory()
        .query({ ...adminGrantQuery, cursor: firstGrant.body.nextCursor })
        .expect(200);
      assert.equal(secondGrant.body.nextCursor, null);
      const adminGrants = [...firstGrant.body.items, ...secondGrant.body.items];
      assert.equal(new Set(adminGrants.map((event) => event.id)).size, 2);
      assert.ok(
        adminGrants.every(
          (event) =>
            event.actorUserId === admin &&
            event.action === 'membership.granted',
        ),
      );
      await actorHistory()
        .query({ actorUserId: outsider })
        .expect(200, { items: [], nextCursor: null });
      await actorHistory().query({ actorUserId: 'invalid' }).expect(400);
      await actorHistory().query({ actorUserId: '' }).expect(400);
      await actorHistory()
        .query({ actorUserId: [admin, target] })
        .expect(400);
      await history(otherOrganization, adminCookie)
        .query({ actorUserId: admin })
        .expect(404);
      const query = { action: 'membership.role_changed', limit: 1 };
      const firstRoleEvent = await history(organization, adminCookie)
        .query(query)
        .expect(200);
      assert.ok(firstRoleEvent.body.nextCursor);
      const secondRoleEvent = await history(organization, adminCookie)
        .query({ ...query, cursor: firstRoleEvent.body.nextCursor })
        .expect(200);
      assert.equal(secondRoleEvent.body.nextCursor, null);
      const forTarget = await actorHistory()
        .query({ targetId: target })
        .expect(200);
      assert.ok(forTarget.body.items.length > 0);
      assert.ok(
        forTarget.body.items.every((event) => event.targetId === target),
      );
      assert.ok(
        !forTarget.body.items.some((event) => event.id === actorEventId),
      );
      const filters = {
        targetId: target,
        actorUserId: admin,
        targetType: 'user',
      };
      const firstTargetPage = await actorHistory()
        .query({ ...filters, limit: 1 })
        .expect(200);
      assert.ok(firstTargetPage.body.nextCursor);
      const restForTarget = await actorHistory()
        .query({ ...filters, cursor: firstTargetPage.body.nextCursor })
        .expect(200);
      assert.equal(restForTarget.body.nextCursor, null);
      assert.deepEqual(
        [...firstTargetPage.body.items, ...restForTarget.body.items],
        forTarget.body.items.filter((event) => event.actorUserId === admin),
      );
      const credentialEvents = await actorHistory()
        .query({ targetType: 'credential' })
        .expect(200);
      assert.deepEqual(
        credentialEvents.body.items.map((event) => event.id),
        [actorEventId],
      );
      await actorHistory()
        .query({ targetType: 'credential', targetId: target })
        .expect(200, { items: [], nextCursor: null });
      await actorHistory().query({ targetType: 'unknown' }).expect(400);
      await actorHistory().query({ targetType: '' }).expect(400);
      await actorHistory()
        .query({ targetType: ['user', 'credential'] })
        .expect(400);
      await actorHistory()
        .query({ targetId: outsider })
        .expect(200, { items: [], nextCursor: null });
      await actorHistory().query({ targetId: '' }).expect(400);
      await actorHistory()
        .query({ targetId: [target, outsider] })
        .expect(400);
      await history(otherOrganization, adminCookie)
        .query({ targetId: target })
        .expect(404);
      assert.deepEqual(
        [...firstRoleEvent.body.items, ...secondRoleEvent.body.items].map(
          (event) => event.requestId,
        ),
        [
          results.find((response) => response.status === 200).headers[
            'x-request-id'
          ],
          changedRole.headers['x-request-id'],
        ],
      );
      assert.equal(
        (await events()).filter(
          (event) => event.action === 'membership.role_changed',
        ).length,
        2,
      );

      siblingWorkspace = await id(
        "INSERT INTO workspaces (organization_id, name) VALUES ($1, 'Sibling workspace') RETURNING id",
        [organization],
      );
      await database.query(
        "INSERT INTO workspace_memberships (organization_id, workspace_id, user_id, role) VALUES ($1, $2, $3, 'admin')",
        [organization, siblingWorkspace, admins[0].user_id],
      );
      const siblingEvent = await id(
        `INSERT INTO audit_events (organization_id, workspace_id, actor_user_id, action, target_type, target_id, request_id)
         SELECT organization_id, $1, actor_user_id, action, target_type, target_id, request_id
         FROM audit_events WHERE organization_id = $2 AND workspace_id = $3 AND id = $4 RETURNING id`,
        [siblingWorkspace, organization, workspace, actorEventId],
      );
      const siblingAuditPath = `/api/v1/organizations/${organization}/workspaces/${siblingWorkspace}/audit-events`;
      const siblingAudit = (eventId) =>
        request(app.getHttpServer())
          .get(eventId ? `${siblingAuditPath}/${eventId}` : siblingAuditPath)
          .set('Cookie', adminCookie);
      const sharedFilters = {
        action: 'credential.created',
        actorUserId: target,
        requestId: auditRequestId,
        targetId: credentialEvents.body.items[0].targetId,
        targetType: 'credential',
      };
      await actorHistory()
        .query(sharedFilters)
        .expect(200, credentialEvents.body);
      const siblingPage = await siblingAudit().query(sharedFilters).expect(200);
      assert.deepEqual(
        siblingPage.body.items.map((event) => event.id),
        [siblingEvent],
      );
      assert.equal(siblingPage.body.nextCursor, null);
      await eventDetails(siblingEvent, adminCookie).expect(404);
      await siblingAudit(actorEventId).expect(404);
      await siblingAudit(siblingEvent).expect(200, siblingPage.body.items[0]);
      const demotedUser = admins[0].user_id === admin ? target : admin;
      await database.query(
        "INSERT INTO workspace_memberships (organization_id, workspace_id, user_id, role) VALUES ($1, $2, $3, 'editor')",
        [organization, siblingWorkspace, demotedUser],
      );
      await readDraft(
        organization,
        workspace,
        draft.workflowId,
        demotedCookie,
      ).expect(200, savedDraft);
      await readDraft(
        organization,
        siblingWorkspace,
        draft.workflowId,
        demotedCookie,
      ).expect(404);
      await saveDraft(siblingWorkspace, demotedCookie)
        .set('Origin', origin)
        .send({ expectedRevision: 2, graph: draft.graph })
        .expect(404);
      await workflowList(organization, siblingWorkspace, demotedCookie).expect(
        200,
        { items: [], nextCursor: null },
      );
      await readDraft(
        organization,
        workspace,
        draft.workflowId,
        demotedCookie,
      ).expect(200, savedDraft);
      const incompleteGraph = {
        nodes: [manualTrigger('start'), { id: 'unknown', type: 'unknown' }],
        edges: [
          { id: 'unfinished', sourceNodeId: 'start', targetNodeId: 'missing' },
        ],
      };
      const incompleteDraft = {
        ...savedDraft,
        revision: 3,
        graph: incompleteGraph,
      };
      const incompleteSave = await saveDraft(workspace, demotedCookie)
        .set('Origin', origin)
        .send({ expectedRevision: 2, graph: incompleteGraph })
        .expect(200, {
          ...incompleteDraft,
          diagnostics: [
            {
              code: 'MISSING_EDGE_ENDPOINT',
              edgeId: 'unfinished',
              message: 'The edge must connect two existing nodes.',
            },
            {
              code: 'UNSUPPORTED_NODE_TYPE',
              nodeId: 'unknown',
              message: 'The node type is not supported.',
            },
          ],
        });
      await readDraft(
        organization,
        workspace,
        draft.workflowId,
        demotedCookie,
      ).expect(200, incompleteDraft);
      await validation(workspace, demotedCookie).expect(200, {
        workflowId: draft.workflowId,
        revision: 3,
        publishable: false,
        diagnostics: incompleteSave.body.diagnostics,
      });
      await validation(siblingWorkspace, demotedCookie).expect(404);
      await runStatus(
        siblingWorkspace,
        draft.workflowId,
        run.runId,
        demotedCookie,
      ).expect(404);
      await database.query(
        'INSERT INTO organization_memberships (organization_id, user_id) VALUES ($1, $2)',
        [organization, outsider],
      );
      await database.query(
        "INSERT INTO workspace_memberships (organization_id, workspace_id, user_id, role) VALUES ($1, $2, $3, 'editor')",
        [organization, workspace, outsider],
      );
      const otherEditorCookie = (
        await session.issueForVerifiedUser(outsider)
      ).split(';')[0];
      await runStatus(
        workspace,
        draft.workflowId,
        run.runId,
        otherEditorCookie,
      ).expect(404);
      await stepHistory(workspace, otherEditorCookie).expect(404);
      await stepHistory(siblingWorkspace, demotedCookie).expect(404);
      await validAdmissionRequest(siblingWorkspace, demotedCookie)
        .send({ expectedRevision: 3 })
        .expect(404);
      await admissionRequest(workspace, demotedCookie)
        .set('Origin', origin)
        .set('Idempotency-Key', 'invalid-draft-fixture')
        .send({ expectedRevision: 3 })
        .expect(422);
      const editorScope = { ...targetScope, userId: demotedUser };
      await assert.rejects(captureSnapshot(editorScope, 3), { status: 422 });
      await assert.rejects(
        captureSnapshot({ ...editorScope, workspaceId: siblingWorkspace }, 3),
        { status: 404 },
      );
      await assert.rejects(
        admitDraftTestRun(
          postgres,
          { ...editorScope, workspaceId: siblingWorkspace },
          draft.workflowId,
          3,
          admissionKey,
        ),
        { status: 404 },
      );
      assert.deepEqual((await snapshots()).rows, expectedSnapshots);
    } finally {
      try {
        const workspaces = [workspace, otherWorkspace, siblingWorkspace].filter(
          Boolean,
        );
        if (workspaces.length) {
          await database.query(
            'DELETE FROM workflow_draft_test_runs WHERE workspace_id = ANY($1::uuid[])',
            [workspaces],
          );
          await database.query(
            'DELETE FROM workflow_draft_snapshots WHERE workspace_id = ANY($1::uuid[])',
            [workspaces],
          );
          await database.query(
            'DELETE FROM workflow_drafts WHERE workspace_id = ANY($1::uuid[])',
            [workspaces],
          );
          await database.query(
            'DELETE FROM workflows WHERE workspace_id = ANY($1::uuid[])',
            [workspaces],
          );
          await database.query(
            'DELETE FROM audit_events WHERE workspace_id = ANY($1::uuid[])',
            [workspaces],
          );
          await database.query(
            'DELETE FROM workspace_memberships WHERE workspace_id = ANY($1::uuid[])',
            [workspaces],
          );
          await database.query(
            'DELETE FROM workspaces WHERE id = ANY($1::uuid[])',
            [workspaces],
          );
        }
        if (organizations.length) {
          await database.query(
            'DELETE FROM organization_memberships WHERE organization_id = ANY($1::uuid[])',
            [organizations],
          );
          await database.query(
            'DELETE FROM organizations WHERE id = ANY($1::uuid[])',
            [organizations],
          );
        }
        if (users.length) {
          await database.query(
            'DELETE FROM sessions WHERE user_id = ANY($1::uuid[])',
            [users],
          );
          await database.query('DELETE FROM users WHERE id = ANY($1::uuid[])', [
            users,
          ]);
        }
      } finally {
        if (previousOrigin === undefined) delete process.env.WEB_ORIGIN;
        else process.env.WEB_ORIGIN = previousOrigin;
        await Promise.all([database.end(), app.close()]);
      }
    }
  },
);
