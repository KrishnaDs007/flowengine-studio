# ADR 0008 — Authentication

Status: Proposed for Phase 0 review.

## Decision

Use OIDC authorization code with PKCE and a NestJS-owned opaque cookie session with server-side membership checks.

Protected API handlers accept the `__Host-flowengine-session` cookie. Its value is a 32-byte opaque token encoded as unpadded base64url. The guard hashes the token with SHA-256 and resolves the user from a matching, unexpired, unrevoked PostgreSQL session. Workspace permission checks run after authentication.

The issuance service accepts a user ID from a verified login flow. It generates a fresh token, stores its hash with an eight-hour expiry, then returns a Set-Cookie value with Secure, HttpOnly, Path=/, SameSite=Lax and the stored expiry. The cookie omits Domain.

The API uses openid-client for discovery and the authorization code exchange with PKCE S256, state and nonce. A five-minute secure browser cookie binds the login transaction and is cleared on callback. The callback verifies the ID token signature and claims, resolves an existing local identity by issuer and subject, and issues a session for that user. Rotation of an existing session and CSRF enforcement for browser mutations remain planned.

## Trade-offs and consequences

An identity provider owns credential entry and recovery. Server-side revocation is straightforward, with added session storage and CSRF enforcement. Provider selection, local profiles and identity enrollment are open for Phase 2.

[Related architecture](../architecture/SECURITY.md).
