# ADR 0002 — Monorepo architecture

Status: Proposed for Phase 0 review.

## Decision

Use pnpm workspaces and Turborepo. Keep app dependencies directed and introduce shared packages with their first consumer.

## Trade-offs and consequences

A single lockfile and atomic cross-package changes reduce coordination. CI must enforce workspace boundaries and cache keys. Independent repositories would permit separate releases at higher coordination cost.

[Related architecture](../architecture/LLD.md).
