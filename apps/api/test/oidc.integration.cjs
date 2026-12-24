const assert = require('node:assert/strict');
const { generateKeyPairSync, sign, createHash } = require('node:crypto');
const { after, before, test } = require('node:test');
const oidc = require('openid-client');
const request = require('supertest');
const { createApi } = require('../dist/create-api.js');
const { OidcClientService } = require('../dist/oidc-client.service.js');
const { PostgresService } = require('../dist/postgres.service.js');
const {
  SessionIssuanceService,
} = require('../dist/session-issuance.service.js');

const issuer = 'https://identity.example';
const clientId = 'flowengine-test';
const redirectUri = 'https://studio.example/api/v1/auth/callback';
const callback = '/api/v1/auth/callback';
const { privateKey, publicKey } = generateKeyPairSync('rsa', {
  modulusLength: 2048,
});
const jwk = {
  ...publicKey.export({ format: 'jwk' }),
  kid: 'test-key',
  alg: 'RS256',
};
let app;

before(async () => {
  app = await createApi({ logger: false });
  await app.init();
});

after(async () => {
  await app?.close();
});

function signIdToken(nonce) {
  const encode = (value) =>
    Buffer.from(JSON.stringify(value)).toString('base64url');
  const issuedAt = Math.floor(Date.now() / 1000);
  const input = `${encode({ alg: 'RS256', kid: jwk.kid })}.${encode({
    iss: issuer,
    sub: 'test-subject',
    aud: clientId,
    nonce,
    iat: issuedAt,
    exp: issuedAt + 60,
  })}`;
  return `${input}.${sign('RSA-SHA256', Buffer.from(input), privateKey).toString('base64url')}`;
}

test('enrolls a verified OIDC identity before issuing a session', async (t) => {
  const config = new oidc.Configuration(
    {
      issuer,
      authorization_endpoint: `${issuer}/authorize`,
      token_endpoint: `${issuer}/token`,
      jwks_uri: `${issuer}/jwks`,
    },
    clientId,
    'fixture-secret',
  );
  oidc.enableNonRepudiationChecks(config);
  const client = app.get(OidcClientService);
  t.mock.method(client, 'getSettings', async () => ({ config, redirectUri }));

  const start = await request(app.getHttpServer())
    .get('/api/v1/auth/login')
    .expect(303);
  const destination = new URL(start.headers.location);
  const cookie = start.headers['set-cookie'][0].split(';')[0];
  const [state, nonce, verifier] = cookie
    .slice(cookie.indexOf('=') + 1)
    .split('.');
  assert.equal(destination.origin, issuer);
  assert.equal(destination.searchParams.get('redirect_uri'), redirectUri);
  assert.equal(destination.searchParams.get('state'), state);
  assert.equal(destination.searchParams.get('nonce'), nonce);
  assert.equal(destination.searchParams.get('code_challenge_method'), 'S256');
  assert.equal(
    destination.searchParams.get('code_challenge'),
    createHash('sha256').update(verifier).digest('base64url'),
  );
  assert.match(
    start.headers['set-cookie'][0],
    /Max-Age=300; Path=\/; Secure; HttpOnly; SameSite=Lax$/,
  );

  let tokenRequests = 0;
  let nonceToSign = 'wrong';
  config[oidc.customFetch] = async (url, options) => {
    if (String(url) === `${issuer}/jwks`) return Response.json({ keys: [jwk] });
    assert.equal(String(url), `${issuer}/token`);
    tokenRequests++;
    const body = new URLSearchParams(options.body);
    assert.equal(body.get('redirect_uri'), redirectUri);
    assert.equal(body.get('code_verifier'), verifier);
    return Response.json({
      access_token: 'fixture-access-token',
      token_type: 'Bearer',
      id_token: signIdToken(nonceToSign),
    });
  };
  const linkedUser = 'verified-user';
  const enrollIdentity = t.mock.method(
    app.get(PostgresService),
    'findOrEnrollIdentityUser',
    async () => linkedUser,
  );
  const issue = t.mock.method(
    app.get(SessionIssuanceService),
    'issueForVerifiedUser',
    async () => '__Host-flowengine-session=fixture; Secure; HttpOnly; Path=/',
  );
  const previousToken = Buffer.alloc(32, 67).toString('base64url');

  const call = (suppliedState) =>
    request(app.getHttpServer())
      .get(callback)
      .query({ code: 'fixture-code', state: suppliedState })
      .set('Cookie', `${cookie}; __Host-flowengine-session=${previousToken}`);
  await call('wrong').expect(401);
  assert.equal(tokenRequests, 0);
  await call(state).expect(401);
  assert.equal(enrollIdentity.mock.callCount(), 0);
  assert.equal(issue.mock.callCount(), 0);

  nonceToSign = nonce;
  const result = await call(state)
    .expect(303)
    .expect('Location', '/')
    .expect('Cache-Control', 'no-store');
  assert.deepEqual(enrollIdentity.mock.calls[0].arguments, [
    issuer,
    'test-subject',
  ]);
  assert.deepEqual(issue.mock.calls[0].arguments, [linkedUser, previousToken]);
  assert.match(
    result.headers['set-cookie'][0],
    /^__Host-flowengine-oidc=; Max-Age=0;/,
  );
  assert.match(result.headers['set-cookie'][1], /^__Host-flowengine-session=/);
});

test('rejects a callback without its browser flow cookie', async () => {
  const result = await request(app.getHttpServer())
    .get(callback)
    .query({ code: 'untrusted', state: 'untrusted' })
    .expect(401);
  assert.match(
    result.headers['set-cookie'][0],
    /^__Host-flowengine-oidc=; Max-Age=0;/,
  );
});
