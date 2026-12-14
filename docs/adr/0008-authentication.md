# ADR 0008 — Authentication

Status: Proposed for Phase 0 review.

## Decision

Use OIDC authorization code with PKCE and a NestJS-owned opaque cookie session with server-side membership checks.

## Trade-offs and consequences

An identity provider owns login and recovery. Server-side revocation is straightforward, with added session storage and CSRF enforcement. Provider, local profile and identity linking are open for Phase 2.

[Related architecture](../architecture/SECURITY.md).
