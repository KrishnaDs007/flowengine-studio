# ADR 0006 — Workflow versioning

Status: Accepted for Phase 3.

## Decision

Use mutable revisioned drafts and immutable numbered published snapshots. Draft tests use private immutable snapshots.

Phase 3 stores each published graph and its source draft revision in a tenant-scoped version row. PostgreSQL protects version rows from mutation. Publishing locks the workflow and records the snapshot and audit event in one transaction. A separate tenant-scoped table stores private draft-test snapshots with their source revision. PostgreSQL rejects updates to those snapshots. Draft-test capture checks the editor grant, expected revision, and graph before inserting the snapshot in the caller's transaction.

## Trade-offs and consequences

Runs stay reproducible at the graph and node contract level. Live credentials and external services can still change behavior. Preserve snapshot references and plan retention separately.

[Related architecture](../architecture/STATE-MACHINES.md).
