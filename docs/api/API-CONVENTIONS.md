# API conventions

Use versioned REST paths under /api/v1, JSON and ISO 8601 UTC timestamps. The API derives organization scope from the authorized workspace. Use opaque IDs and cursor pagination ordered by timestamp plus ID. Use a standard problem response with stable code, message, field errors when present and request ID. Return 401 for missing authentication, 404 for an object outside visible scope, 403 for an action forbidden on an already visible object, 409 for revision or idempotency conflict, 422 for invalid graph and 429 for limits. Never include internal exception text.

Send explicit draft revisions with mutations. Scope Idempotency-Key by workspace, actor and operation, and persist a request hash with the accepted run. Treat browser mutations as CSRF-protected. Credentials use write-only request fields. See [draft API contract](CONTRACT.md).

## Service liveness

The API starter serves GET /health on http://127.0.0.1:4000. It returns HTTP 200 with a JSON status of ok when the process can serve requests. It does not check database, worker, or provider readiness. Build and start the API from the repository root.

```powershell
pnpm.cmd --filter '@flowengine/api' run build
pnpm.cmd --filter '@flowengine/api' run start
```
