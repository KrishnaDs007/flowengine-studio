# ADR 0009 — Credential encryption

Status: Proposed for Phase 0 review.

## Decision

Use envelope encryption with AES-256-GCM, unique nonce per encryption under a key, per-version data keys and an environment-specific key provider. Store key version and workspace-bound associated data.

## Trade-offs and consequences

Database disclosure alone does not reveal secrets. Limit unwrap access to trusted runtime identities and rehearse rewrap, revocation and recovery. Choose a production key provider before use with real secrets.

[Related architecture](../architecture/SECURITY.md).
