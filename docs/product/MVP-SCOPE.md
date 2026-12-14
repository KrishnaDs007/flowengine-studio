# MVP scope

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
