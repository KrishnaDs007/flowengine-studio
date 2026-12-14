# High-level architecture

Status: Proposed target architecture. See [current component status](STACK-AND-COMPONENTS.md).

The browser uses a Next.js App Router application. A same-origin reverse proxy routes /api and SSE to a NestJS modular monolith. Separately runnable workers execute workflows from BullMQ. PostgreSQL owns workflows, runs, step attempts, leases, events and outbox records. Redis carries dispatch hints. External APIs and AI providers are reachable through controlled worker adapters. A planned FastAPI service handles specialized AI processing through an internal API.

```mermaid
flowchart LR
  B[Browser] --> P[Same-origin gateway]
  P --> W[Next.js web]
  P --> A[NestJS API]
  A --> D[(PostgreSQL)]
  R[Outbox relay and reconciler] --> D
  R --> Q[(Redis and BullMQ)]
  Q --> X[Execution workers]
  X --> D
  X --> E[Controlled external adapters]
  X --> S[Internal FastAPI AI service]
```

The modular monolith keeps authorization and publishing within local transaction boundaries. Workers scale separately because their work blocks on providers and can outlive HTTP requests. Splitting domain services now would turn local invariants into distributed coordination problems.

Scale stateless API replicas behind the gateway, tune coordinator batches and queue lag, and cap provider and tenant concurrency before adding workers. Separate PostgreSQL connection budgets for API, worker, relay and monitoring. Long-lived SSE responses release database connections between reads.

See [module boundaries](LLD.md), [database](DATABASE-DESIGN.md), [execution](EXECUTION-ENGINE.md) and [deployment](DEPLOYMENT.md).
