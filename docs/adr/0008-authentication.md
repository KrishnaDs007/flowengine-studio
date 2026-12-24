# ADR 0008 — Authentication

Status: Proposed for Phase 0 review.

## Decision

Use OIDC authorization code with PKCE and a NestJS-owned opaque cookie session with server-side membership checks.

Protected API handlers accept the `__Host-flowengine-session` cookie. Its value is a 32-byte opaque token encoded as unpadded base64url. The guard hashes the token with SHA-256 and resolves the user from a matching, unexpired, unrevoked PostgreSQL session. Workspace permission checks run after authentication. Session issuance will set Secure, HttpOnly, Path=/ and SameSite attributes and omit Domain. Login, issuance and CSRF enforcement for browser mutations remain planned.

## Trade-offs and consequences

An identity provider owns login and recovery. Server-side revocation is straightforward, with added session storage and CSRF enforcement. Provider, local profile and identity linking are open for Phase 2.

[Related architecture](../architecture/SECURITY.md).
