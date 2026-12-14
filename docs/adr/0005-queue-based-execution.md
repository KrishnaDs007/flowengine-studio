# ADR 0005 — Queue-based execution

Status: Proposed for Phase 0 review.

## Decision

Dispatch via a PostgreSQL transactional outbox and Redis/BullMQ. Reconcile due work from PostgreSQL.

## Trade-offs and consequences

Duplicate delivery and full Redis loss are recoverable with database claims, fencing and idempotent dispatch. This costs a relay and reconciler. Inline request execution cannot give the same retry and recovery model.

[Related architecture](../architecture/EXECUTION-ENGINE.md).
