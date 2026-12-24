const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const { test } = require('node:test');
const {
  SessionIssuanceService,
} = require('../dist/session-issuance.service.js');

test('issues fresh cookies and only passes token hashes to persistence', async () => {
  const expiresAt = new Date('2026-12-24T12:00:00Z');
  const sessions = [];
  const issuer = new SessionIssuanceService({
    async createSession(userId, tokenHash, previousTokenHash) {
      sessions.push({ userId, tokenHash, previousTokenHash });
      return expiresAt;
    },
  });

  const previous = Buffer.alloc(32, 67).toString('base64url');
  for (const priorToken of [null, previous]) {
    const cookie = await issuer.issueForVerifiedUser(
      'verified-user',
      priorToken,
    );
    const match =
      /^__Host-flowengine-session=([A-Za-z0-9_-]{43}); Path=\/; Secure; HttpOnly; SameSite=Lax; Expires=(.+)$/.exec(
        cookie,
      );
    assert.ok(match);
    const [, token, expiry] = match;
    assert.equal(Buffer.from(token, 'base64url').length, 32);
    assert.equal(expiry, expiresAt.toUTCString());
    assert.deepEqual(sessions.at(-1), {
      userId: 'verified-user',
      tokenHash: createHash('sha256').update(token).digest('hex'),
      previousTokenHash: priorToken
        ? createHash('sha256').update(priorToken).digest('hex')
        : null,
    });
  }
  assert.notEqual(sessions[0].tokenHash, sessions[1].tokenHash);
});

test('does not return a session cookie when persistence fails', async () => {
  const failure = new Error('Database unavailable');
  const issuer = new SessionIssuanceService({
    async createSession() {
      throw failure;
    },
  });
  await assert.rejects(issuer.issueForVerifiedUser('verified-user'), failure);
});
