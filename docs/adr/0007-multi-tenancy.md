# ADR 0007 — Multi-tenancy

Status: Proposed for Phase 0 review.

## Decision

Use shared PostgreSQL tables with organization and workspace scoping, explicit authorization and scoped foreign keys.

## Trade-offs and consequences

This keeps early operations economical. Every repository and stream must enforce scope. Consider RLS after proving transaction and pooling behavior, and separate databases only when tenancy requirements justify them.

[Related architecture](../architecture/DATABASE-DESIGN.md).
