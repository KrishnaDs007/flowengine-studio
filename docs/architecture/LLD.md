# Module and package boundaries

| Boundary | Responsibility |
| --- | --- |
| Identity | Sessions, users, profiles and external identity links |
| Tenancy | Organizations, workspaces, memberships, authorization and invitations |
| Workflows | Draft graphs, nodes, connections, validation, publishing and versions |
| Triggers | Manual, webhook and scheduled invocation with source deduplication |
| Runs | Run admission, cancellation, history, events and logs |
| Secrets and integrations | Credential metadata, access policy, provider registry and encrypted storage |
| Operations | Audit, settings, usage and quota enforcement |
| Product extensions | Templates and user notifications after MVP. Billing and platform administration are future domains. |

The API validates requests, resolves actor and scope, then calls domain services. The worker and relay take trusted internal commands through database-backed repositories. Node handlers accept validated configuration, inputs, an abort signal, deadline, scoped credentials resolver and stable invocation identity. Results carry typed outputs or a classified error. Node handlers never decide retries or transition run state.

```text
apps/                   web, api, worker, ai-service
packages/               contracts, database, workflow-engine, node-sdk
                        ui, design-tokens, configuration, logger
                        typescript-config, eslint-config, test-utils
docs/                   product, design, architecture, api, adr, development
infrastructure/         docker, scripts
.github/                workflows
```

Phase 1 introduces root tooling and only shared configurations with real consumers. Add packages when the roadmap introduces their first consumer. The engine depends on contracts and node-sdk, with persistence and queue ports supplied by app wiring. Node-sdk depends on contracts. API and worker can use database, configuration and logger. Web may use contracts, UI and design tokens. UI can use design tokens. Contracts expose transport and graph shapes independent of Prisma. Shared packages never import apps. No React or Next.js enters the engine dependency graph. Test-utils stays test-only.
