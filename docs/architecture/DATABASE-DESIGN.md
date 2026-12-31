# Database design

PostgreSQL is authoritative. Use UUIDs, UTC timestamps, foreign keys, explicit state checks and parameterized queries. Phase 2 includes Prisma migrations for users, external identities, sessions, organizations, workspaces, memberships and workspace audit events. Phase 3 starts with workflow and draft persistence. SQL migrations can express composite constraints, partial indexes and lease queries that require direct SQL.

The initial migration links each external identity to a user and enforces a unique issuer and subject pair. PostgreSQL generates UUIDs and timestamps. The foreign key restricts user deletion while identity rows still reference that user.

Each session belongs to a user and stores a unique hash of its opaque token, a creation timestamp, an expiry timestamp and an optional revocation timestamp. Indexes support lookup by user and cleanup by expiry. Session rows must be removed before deleting their user. The API issues a session after verified OIDC login, checks active sessions on protected routes, and revokes the current session on logout.

| Records | Integrity and access |
| --- | --- |
| users, identities, sessions | Unique issuer and subject for identity. Unique hashed session token and expiry index. |
| organizations, workspaces, memberships | Workspace belongs to one organization. Membership and grants are unique per actor and scope. |
| workflows, workflow_drafts | One mutable draft per workflow. Revision increments on every write. Archive rather than remove referenced workflows. |
| workflow_versions, workflow_draft_snapshots | Immutable graph copies and node contract versions. Published versions use a unique number within a workflow. Private draft snapshots retain their source revision. |
| trigger_bindings, trigger_receipts | Bind published versions at admission. Unique trigger and delivery ID or scheduled occurrence. |
| runs, run_steps, step_attempts | Persist graph snapshot, actor, source and status. Unique step by run and node. Separate attempts with lease expiry and fencing generation. |
| workflow_draft_test_steps | Completed draft-test nodes in execution order. Each step inherits scope from its owning run. |
| run_events, outbox | Unique per-run sequence. Outbox rows have availability, lease, dispatch generation and retry metadata. |
| credentials, credential_versions | Workspace scope, encrypted payload and wrapped key metadata. Keep secret values out of graphs. |
| audit_events, usage counters | Tenant-scoped audit metadata and atomic quota counters. |

Workflows reference a workspace by organization ID and workspace ID. A draft references its workflow by both scope fields and the workflow ID. The draft key enforces one mutable draft per workflow, with a default revision of 1 and an empty JSON graph. The create route inserts the workflow and its draft in one atomic SQL statement. The save route replaces the graph and increments the revision in a single update scoped by tenant, workflow ID, and expected revision.

Workflow versions store the graph, source draft revision, version number, and publication timestamp. A composite foreign key keeps each version in its workflow's tenant scope. Version numbers are unique within a workflow. A PostgreSQL trigger rejects updates, deletes, and truncation of the version table. Publishing locks the workflow before allocating the next version number and protects the draft from concurrent edits until the version and audit event commit.

Private draft-test snapshots store a graph copy and its source revision under the workflow's organization and workspace. PostgreSQL rejects updates and prevents deletion while a run references the snapshot. The admission helper locks the workflow to serialize retries. A unique key scoped to organization, workspace, workflow, and requester identifies an admitted run. Authorized retries of the same revision return that run even after the draft changes. Reusing the key with a different revision returns 409. The API accepts keys of 1 to 128 printable ASCII characters excluding spaces. Dispatch is planned.

Each workspace belongs to one organization. PostgreSQL restricts deletion of organizations that have workspaces. Workspace memberships use composite foreign keys to require a workspace and a user membership in the same organization. The admin membership list uses organization and workspace predicates and an index ordered by membership creation time and user ID. See the [multi-tenancy ADR](../adr/0007-multi-tenancy.md) for roles and revocation behavior.

Workspace discovery starts from the authenticated user's workspace memberships and joins workspaces using both tenant identifiers. Its index is ordered by user ID, grant time and workspace ID for bounded cursor queries. Workspace details filter by workspace ID. The organization-scoped list checks organization membership and filters workspace grants by both user and organization.

Organization discovery queries the authenticated user's organization memberships independently of workspace grants. Its index orders rows by user ID, membership creation time and organization ID. Organization details use the same membership scope with an organization ID filter.

Workspace audit events record an actor, action, target type and ID, request ID and creation time. A composite foreign key checks workspace ownership. Indexes support newest-first cursor ordering by creation time and event ID within the workspace, including queries filtered by exact action, request ID, or target ID. Historical actor references survive membership removal. The API commits workspace membership grants, role changes and revocations with their audit events in one transaction. Audit reads require workspace admin permission and filter by both organization and workspace in PostgreSQL. Retention controls are planned.

The API grant lookup binds organization, workspace and authenticated user IDs as query parameters and matches them against the membership primary key. A missing row returns no grant for that scope. The API's PostgreSQL provider supplies the executor from a shared pool. The workspace permission guard resolves the scope from the authenticated session and URL before enforcing permissions on membership and audit routes.

Workspace-scoped rows carry organization and workspace identifiers. Use composite foreign keys for cross-record tenant integrity and scoped predicates on every read and write. Index runs by scope, time and ID for cursor paging, and index ready work by status and availability. Use independent retention policies for payloads, logs, metadata and audit. Verify deletion and backup restoration before production.

Publish under a workflow lock with expected draft revision. Admission atomically records source dedupe, graph snapshot reference, initial steps, events and dispatch intents. A step transition atomically commits outcome, newly eligible steps, events and dispatch intents. Make network calls outside database transactions. Use bounded batches and row locking with SKIP LOCKED for relay claims. Use compare-and-set fences for worker writes.
