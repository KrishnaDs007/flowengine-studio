# ADR 0003 — Modular monolith

Status: Proposed for Phase 0 review.

## Decision

Use a NestJS API with domain modules and separately deployed worker processes.

## Trade-offs and consequences

Local transactions simplify shared invariants. Process isolation handles execution load. Extract services only when measurable scaling or ownership warrants it.

[Related architecture](../architecture/HLD.md).
