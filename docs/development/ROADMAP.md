# Roadmap

| Phase | Implementation outcome |
| --- | --- |
| 0 | Repository audit, design source reconciliation, proposed stack, contracts and ADRs |
| 1 | pnpm/Turbo workspace, common tooling, local Compose, environment contracts and CI |
| 2 | API foundation, identity, roles, tenant repositories and audit |
| 3 | Draft graph, validation, immutable versions and publishing |
| 4 | Run admission, durable scheduler, outbox, workers and crash recovery |
| 5 | Credentials, HTTP and AI integrations with controlled egress |
| 6 | Indus tokens and accessible UI primitives and app shell |
| 7 | Workspace screens, accessible workflow editor and publish flow |
| 8 | Run history, attempt logs, cancellation and replayable SSE |
| 9 | Integration and end-to-end tests, load, accessibility and security hardening |
| 10 | Deployment, runbooks, demo workflow and portfolio presentation |

Later phases cover billing, marketplace, enterprise controls and advanced AI features.

## Phase 1 tasks and acceptance

1. Present and confirm exact dependency and image pins. Use Node 24 LTS, pnpm workspaces and Turbo. Pin the package manager and commit the generated lockfile once Phase 1 is authorized.
2. Configure strict TypeScript, ESLint and Prettier. Root commands run from PowerShell and Linux CI. A small workspace smoke fixture proves lint, typecheck, test and build without introducing product features.
3. Add PostgreSQL and Redis to Compose with health checks, named volumes and loopback host bindings. Both start on a clean machine and remain healthy after restart. Stop/start preserves data.
4. Document config names, validate required values at the tooling boundary and keep real secrets out of Git. The example stays tracked and local overrides ignored.
5. Add GitHub Actions with a frozen install and required checks on PRs. Perform a clean Windows checkout smoke run and Linux CI run using the same Node and pnpm pins. Update [progress](PROGRESS.md) with commands and outcomes.

App frameworks, authentication, migrations and execution code belong to their implementation phases. Introduce a workspace package only when its boundary has a consumer.

## Phase 2 handoff

- API foundations covered versioned routes, request IDs, validation, error responses, and request logging. See [API conventions](../api/API-CONVENTIONS.md).
- Identity and access covered OIDC login, server-side sessions, browser mutation protection, tenant discovery, and workspace grants. See the [API contract](../api/CONTRACT.md).
- Workspace audit covered transactional membership events, role transitions, filtered history, and isolated event reads. See the [database design](../architecture/DATABASE-DESIGN.md).

The final audit batch passed hosted Python and PostgreSQL/Redis checks on `feat/audit_schema`. Review and merge the audit batch through the normal PR workflow, including the JavaScript checks, then verify the resulting `main` run before handing off to Phase 3. See the [progress log](PROGRESS.md) for the verified commit and runs.

Phase 3 starts with tenant-scoped workflow drafts, graph validation, and immutable published versions. Run execution, credentials, and audit retention remain follow-up work.
