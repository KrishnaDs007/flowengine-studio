# API conventions

Product routes default to /api/v1 through NestJS URI versioning. Use JSON and ISO 8601 UTC timestamps. Service liveness is available at GET /health outside the API prefix. The API derives organization scope from the authorized workspace. Use opaque IDs and cursor pagination ordered by timestamp plus ID. Use a standard problem response with stable code, message, field errors when present and request ID. Return 401 for missing authentication, 404 for an object outside visible scope, 403 for an action forbidden on an already visible object, 409 for revision or idempotency conflict, 422 for invalid graph and 429 for limits. Never include internal exception text.

Send explicit draft revisions with mutations. Scope Idempotency-Key by workspace, actor and operation, and persist a request hash with the accepted run. Treat browser mutations as CSRF-protected. Credentials use write-only request fields. See [draft API contract](CONTRACT.md).

## Request IDs

Every API response includes an X-Request-Id header containing a server-generated UUID. Include that ID when reporting a failed request. The API assigns a fresh ID even when the client supplies an X-Request-Id header.

## Error responses

The API preserves the HTTP error status and returns JSON with code, message, and requestId. The code uses HTTP_<status>, such as HTTP_404. The message uses the standard HTTP status phrase. The requestId matches the X-Request-Id response header. Unexpected errors return HTTP 500 with the generic Internal Server Error message.

## Request validation

Use DTO classes with explicit validation decorators for request bodies and query objects. The global validation pipe rejects undeclared fields and invalid values with HTTP 400. The response uses the standard error format and includes the request ID.

## Workspace permissions

Import `PostgresModule` in protected controller modules. Use `RequireSession` for handlers that need an active server-side session. Use `RequireWorkspacePermission` for handlers with `organizationId` and `workspaceId` route parameters. It authenticates the session first and checks the current grant against both route identifiers. It returns 401 without an active session, 400 for malformed scope, 404 for an absent grant and 403 when a visible workspace grant lacks the required permission. Product workspace handlers are planned.

For session-protected methods other than GET, HEAD and OPTIONS, the browser's Origin header must exactly match the configured WEB_ORIGIN. Missing, opaque or mismatched origins return 403 when a session cookie is present. A missing or invalid WEB_ORIGIN returns 503 for these requests. Keep ordinary GET and HEAD handlers read-only.

`GET /api/v1/auth/login` starts the OIDC flow. The provider returns the browser to `GET /api/v1/auth/callback`, which resolves or enrolls the verified identity, replaces any active session sent in that browser's session cookie, and redirects to the same-origin root. Enrollment creates a local account without tenant access. A rejected OIDC response returns 401. Unavailable OIDC configuration or discovery returns 503.

`GET /api/v1/auth/session` returns 200 with the current `userId` and `Cache-Control: no-store`. A missing or inactive session returns 401.

`POST /api/v1/auth/logout` requires the active session cookie and trusted browser origin. It revokes the current session, expires its cookie and returns 204. Later requests with that revoked cookie return 401. Logout leaves the user's other sessions active.

## Service liveness

By default, the API starter serves GET /health on http://127.0.0.1:4000. Set API_PORT in the process environment or the optional root .env file to use a different loopback port. Use an integer from 1 to 65535. Process values take precedence, and invalid values stop startup. It returns HTTP 200 with a JSON status of ok when the process can serve requests. It does not check database, worker, or provider readiness. Build and start the API from the repository root.

```powershell
pnpm.cmd --filter '@flowengine/api' run build
pnpm.cmd --filter '@flowengine/api' run start
```
