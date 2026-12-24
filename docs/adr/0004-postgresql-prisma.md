# ADR 0004 — PostgreSQL and Prisma

Status: Proposed for Phase 0 review.

## Decision

Use PostgreSQL as the durable source and Prisma for common access. Use reviewed parameterized SQL where queue claims and advanced constraints require it.

The API executes its parameterized workspace grant query through one lazy node-postgres pool per process. Prisma continues to manage migrations. Pool shutdown follows the NestJS application lifecycle.

## Trade-offs and consequences

Relational integrity and atomic writes simplify recovery. Prisma saves CRUD work but cannot express every operational constraint. Verify driver behavior and pool settings.

[Related architecture](../architecture/DATABASE-DESIGN.md).
