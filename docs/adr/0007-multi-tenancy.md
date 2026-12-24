# ADR 0007 — Multi-tenancy

Status: Proposed for Phase 0 review.

## Decision

Use shared PostgreSQL tables with organization and workspace scoping, explicit authorization and scoped foreign keys.

The Phase 2 schema gives each user at most one membership per organization and one role grant per workspace. Initial workspace roles are admin, editor and operator, based on the product requirements. A grant requires membership in the workspace's organization. Removing the organization membership deletes its workspace grants. The application permission policy and audit trail are planned.

## Trade-offs and consequences

This keeps early operations economical. Every repository and stream must enforce scope. Consider RLS after proving transaction and pooling behavior, and separate databases only when tenancy requirements justify them.

[Related architecture](../architecture/DATABASE-DESIGN.md).
