# ADR 0006 — Workflow versioning

Status: Proposed for Phase 0 review.

## Decision

Use mutable revisioned drafts and immutable numbered published snapshots. Draft tests use private immutable snapshots.

## Trade-offs and consequences

Runs stay reproducible at the graph and node contract level. Live credentials and external services can still change behavior. Preserve snapshot references and plan retention separately.

[Related architecture](../architecture/STATE-MACHINES.md).
