# ADR 0008 — Authentication

Status: Proposed for Phase 0 review.

## Decision

Use OIDC authorization code with PKCE and a NestJS-owned opaque cookie session with server-side membership checks.

Protected API handlers accept the `__Host-flowengine-session` cookie. Its value is a 32-byte opaque token encoded as unpadded base64url. The guard hashes the token with SHA-256 and resolves the user from a matching, unexpired, unrevoked PostgreSQL session. Workspace permission checks run after authentication.

The issuance service accepts a user ID from a verified login flow. It generates a fresh token, stores its hash with an eight-hour expiry, then returns a Set-Cookie value with Secure, HttpOnly, Path=/, SameSite=Lax and the stored expiry. The cookie omits Domain.

The API uses openid-client for discovery and the authorization code exchange with PKCE S256, state and nonce. A five-minute secure browser cookie binds the login transaction and is cleared on callback. After verifying the ID token signature and claims, the callback resolves the local identity by issuer and subject. On first login it creates a user and identity in one PostgreSQL statement. Enrollment grants no organization or workspace access. Email and profile claims are excluded from account matching.

Successful login revokes the active session represented by the incoming browser cookie, including when the browser switches accounts. PostgreSQL revokes the previous session and inserts the replacement in one atomic statement. If the insert fails, the previous session stays active. Other sessions remain active.

The session guard requires an exact match between the browser's Origin header and the configured WEB_ORIGIN for methods other than GET, HEAD and OPTIONS. This applies to both session-only and workspace-protected handlers. The OIDC callback binds its own login transaction through state, nonce and PKCE. [OWASP origin verification guidance](https://cheatsheetseries.owasp.org/cheatsheets/Cross-Site_Request_Forgery_Prevention_Cheat_Sheet.html#using-standard-headers-to-verify-origin)

Logout revokes the current application session in PostgreSQL and expires its browser cookie after the update succeeds. The update is scoped to the authenticated user and session token hash. Other application sessions and the identity provider's session remain active.

## Trade-offs and consequences

An identity provider owns credential entry and recovery. Server-side revocation is straightforward, with added session storage and CSRF enforcement. Provider selection, local profiles and linking additional identities to an existing account are open for Phase 2.

[Related architecture](../architecture/SECURITY.md).
