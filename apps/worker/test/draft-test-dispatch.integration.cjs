const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { test } = require('node:test');
const { Queue } = require('bullmq');
const { Pool } = require('pg');
const {
  draftTestJobName,
  draftTestQueueName,
  relayDraftTestBatch,
} = require('../dist/draft-test-dispatch.js');
const { getRedisConnection } = require('../dist/queue.js');

test('relays admitted draft tests once and retries unacknowledged deliveries', async () => {
  const database = new Pool({ connectionString: process.env.DATABASE_URL });
  const queue = new Queue(draftTestQueueName, {
    connection: {
      ...getRedisConnection(),
      connectTimeout: 5_000,
      retryStrategy: () => null,
    },
    prefix: `relay-test-${randomUUID()}`,
  });
  queue.on('error', () => {});
  let fixture;
  try {
    await queue.waitUntilReady();
    const { rows } = await database.query(
      `WITH actor AS (INSERT INTO users DEFAULT VALUES RETURNING id),
       org AS (INSERT INTO organizations (name) VALUES ('Relay fixture') RETURNING id),
       ws AS (
         INSERT INTO workspaces (organization_id, name)
         SELECT id, 'Relay workspace' FROM org RETURNING id, organization_id
       ), workflow AS (
         INSERT INTO workflows (organization_id, workspace_id, name)
         SELECT organization_id, id, 'Relay workflow' FROM ws RETURNING id, organization_id, workspace_id
       ), snapshot AS (
         INSERT INTO workflow_draft_snapshots
           (organization_id, workspace_id, workflow_id, source_draft_revision, graph)
         SELECT organization_id, workspace_id, id, 1, '{"nodes":[],"edges":[]}' FROM workflow
         RETURNING id, organization_id, workspace_id, workflow_id
       )
       INSERT INTO workflow_draft_test_runs
         (organization_id, workspace_id, workflow_id, snapshot_id, requested_by_id)
       SELECT organization_id, workspace_id, workflow_id, snapshot.id, actor.id FROM snapshot CROSS JOIN actor
       RETURNING id, organization_id, workspace_id, workflow_id, snapshot_id, requested_by_id`,
    );
    fixture = rows[0];
    const { id } = fixture;
    const state = async () =>
      (
        await database.query(
          'SELECT dispatched_at, lease_token FROM workflow_draft_test_dispatches WHERE run_id = $1',
          [id],
        )
      ).rows[0];
    const jobId = `draft-test-${id}`;
    const unavailable = {
      add: async () => {
        throw new Error('Redis unavailable');
      },
    };
    assert.deepEqual(await relayDraftTestBatch(database, unavailable), {
      dispatched: 0,
      failed: 1,
    });
    const pending = await state();
    assert.equal(pending.dispatched_at, null);
    assert.ok(pending.lease_token);
    assert.deepEqual(await relayDraftTestBatch(database, queue), {
      dispatched: 0,
      failed: 0,
    });

    await queue.add(draftTestJobName, { runId: id }, { jobId });
    await database.query(
      "UPDATE workflow_draft_test_dispatches SET lease_until = clock_timestamp() - interval '1 second' WHERE run_id = $1",
      [id],
    );
    const results = await Promise.all([
      relayDraftTestBatch(database, queue),
      relayDraftTestBatch(database, queue),
    ]);
    assert.equal(
      results.reduce((sum, result) => sum + result.dispatched, 0),
      1,
    );
    assert.ok(results.every((result) => result.failed === 0));
    assert.equal(await queue.getWaitingCount(), 1);
    const job = await queue.getJob(jobId);
    assert.equal(job.name, draftTestJobName);
    assert.deepEqual(job.data, { runId: id });
    const delivered = await state();
    assert.ok(delivered.dispatched_at);
    assert.equal(delivered.lease_token, null);
    assert.deepEqual(await relayDraftTestBatch(database, queue), {
      dispatched: 0,
      failed: 0,
    });
  } finally {
    try {
      if (fixture) {
        await database.query(
          'DELETE FROM workflow_draft_test_runs WHERE id = $1',
          [fixture.id],
        );
        await database.query(
          'DELETE FROM workflow_draft_snapshots WHERE id = $1',
          [fixture.snapshot_id],
        );
        await database.query('DELETE FROM workflows WHERE id = $1', [
          fixture.workflow_id,
        ]);
        await database.query('DELETE FROM workspaces WHERE id = $1', [
          fixture.workspace_id,
        ]);
        await database.query('DELETE FROM organizations WHERE id = $1', [
          fixture.organization_id,
        ]);
        await database.query('DELETE FROM users WHERE id = $1', [
          fixture.requested_by_id,
        ]);
      }
      await queue.obliterate();
    } finally {
      await Promise.all([queue.close(), database.end()]);
    }
  }
});
