# Deployment and operations

Local development uses Docker Compose for PostgreSQL and Redis plus host pnpm commands on Windows or Linux. Stage and production use separate secrets, databases and queues. Deploy web, API and workers as independent processes with a same-origin gateway, TLS, no SSE buffering and an idle timeout above heartbeat cadence. Run relay and reconciliation as worker-side processes with DB lease ownership.

Use GitHub Actions for frozen installs and lint, typecheck, build and tests. Later build immutable images and apply backward-compatible migrations through a dedicated release job. Roll out additive schemas first, then code, then remove legacy fields after the old processes drain. Worker shutdown stops new claims and gives active leases a bounded drain period.

Emit structured Pino logs enriched with request, run and step IDs. Propagate trace context across queue dispatch and provider calls using OpenTelemetry. Monitor oldest outbox row, queue latency, lease expiry, success and failure, provider throttling, SSE connections and PostgreSQL saturation. Alert on stalled work and test backup restoration, including the Redis-rebuild path. Use low-cardinality metrics and redact payloads. Hosting and production SLOs remain proposed in [quality requirements](../product/PRD.md#non-functional-requirements).
