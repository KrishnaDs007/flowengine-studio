# FlowEngine Studio product requirements

Intelligence in every connection.

FlowEngine Studio gives developers and small operations teams a visual way to author API and AI workflows, publish predictable versions and diagnose production runs. A developer authors and tests a draft, a workspace operator publishes and monitors, and an administrator manages access and credentials.

The first release succeeds when a scoped user can build a webhook → validation → AI classification → conditional action workflow, test it manually, publish it, trigger it twice with one delivery identity, and explain the resulting run from its timeline. A second tenant cannot access its resources. Provider and Redis disruptions leave an observable outcome or recoverable work.

## MVP scope

| Area | MVP |
| --- | --- |
| Access | Sign-in, profiles, organizations, workspaces, memberships and scoped permissions |
| Authoring | Visual editor, typed port connections, DAG validation, drafts and immutable published versions |
| Triggers | Manual, authenticated webhook and scheduled |
| Actions | HTTP request, AI model invocation, structured AI output, JSON transformation, set variables and data validation |
| Logic | Conditional branch, switch and durable delay |
| Utilities | Logging and execution result output |
| Operations | Manual tests, cancellation, bounded retries and timeouts, execution history, node logs, live updates, failure reporting and audit trail |
| Settings | Scoped credentials, workspace settings and enforceable quotas |

Start with one AI provider adapter and a constrained declarative transformation vocabulary. Use four top-level picker categories. HTTP, AI and Data can appear as action subgroups.

Defer public templates, standalone notifications, marketplace, billing, platform administration, enterprise SSO, arbitrary code, loops, subworkflows and custom plugins. Workflow alerts and access emails are separate from a general notifications module.

## Functional requirements

| ID | Requirement and acceptance |
| --- | --- |
| F01 | Admin grants workspace access. Revocation denies subsequent mutations and closes an affected SSE subscription within the documented reauthorization interval. |
| F02 | Editor saves a draft with expected revision. Concurrent edits return a conflict with the current revision. Cycles, invalid handles and unconnected required inputs prevent publish. |
| F03 | Publish an immutable numbered snapshot. A manual draft test records its own snapshot. Reruns preserve original version and provenance. |
| F04 | Manual, webhook and scheduled triggers admit one run per event identity. Same idempotency key with a different manual payload returns a conflict. |
| F05 | Workers execute typed nodes under limits. Delay survives restart. Retries and timeouts are visible per attempt. |
| F06 | Authorized operators cancel runs. No new step launches after the DB cancellation transition. The UI shows a pending cancellation until settlement. |
| F07 | History, step details and reconnectable live events expose sanitized failures and attempt timing without credentials. |
| F08 | Admins can create, rotate and revoke scoped credentials, and inspect audit metadata. Secret plaintext is accepted only at ingestion and used only for authorized execution. |
| F09 | Enforce per-tenant quotas before admission and while dispatching work. Show actionable errors for quota and configuration issues. |

## Non-functional requirements

These are initial test targets for review, not measured production SLOs.

- Isolation. Cross-tenant object access and event subscription must fail consistently. Release tests include two tenants and revoked membership.
- Reliability. After API, worker or Redis restart, persisted accepted work reaches a terminal state or remains visibly retryable. Production recovery objectives and backup cadence need approval.
- Performance. Start with load-test targets of p95 under 500 ms for authenticated reads and under 2 seconds from event commit to connected UI at 20 active runs and 50 SSE clients. Record hardware, payload and provider stubs with results.
- Limits. Propose 100 nodes per graph, 256 KiB input/event payloads, 30-second node timeout by default and 10 concurrently executing steps per workspace. Confirm with load testing and allow separately bounded run duration for Delay.
- Accessibility. Meet WCAG 2.2 AA across themes and provide a keyboard path for editing and connecting nodes.
- Privacy. Establish log and payload retention, deletion and redaction before external beta. Keep telemetry free of credentials and unredacted provider payloads.
