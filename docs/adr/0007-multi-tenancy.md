# ADR 0007 — Multi-tenancy

Status: Proposed for Phase 0 review.

## Decision

Use shared PostgreSQL tables with organization and workspace scoping, explicit authorization and scoped foreign keys.

The Phase 2 schema gives each user at most one membership per organization and one role grant per workspace. A grant requires membership in the workspace's organization. Removing the organization membership deletes its workspace grants.

The initial application permission policy follows the product requirements. Admins manage memberships and credentials and read audit metadata. Editors edit and test drafts. Operators publish workflows, read runs and cancel runs. Each action requires its explicit role and a grant for the same organization, workspace and authenticated user. Roles have no implicit hierarchy. The API's PostgreSQL provider queries the grant using all three identifiers. A NestJS guard enforces this policy on decorated handlers after session authentication. Stream enforcement is planned.

Editors and operators can list workflow summaries within their current workspace grant.

## Trade-offs and consequences

Workspace details expose the caller's effective action names from the same role policy used by the API guard. The API checks the current grant again when handling a protected action.

Audit events for new role changes store the previous and new workspace roles in typed columns. PostgreSQL requires two distinct roles on new role-change events and no role values on other actions. Existing audit events remain readable with null values for unknown transitions.

The workspace grant, role change and revoke routes serialize updates on the workspace row and recheck the actor's role inside the transaction. The routes reject demotion or removal of the last workspace admin. A future organization membership removal route must enforce the same invariant for workspaces whose grants would be removed by cascade.

Workspace audit records use a composite organization and workspace key. The actor references the user so that membership revocation preserves the historical record. The API writer uses the scope and permission established by the route guard and appends an allowlisted action, target type and ID, and server-generated request ID. The membership grant and revoke routes use `runMutation` to execute their scoped SQL and append the audit row on one PostgreSQL connection. They derive the target ID from the mutation result. Either write failing rolls back both. Append-only database privileges and retention operations are planned.

This keeps early operations economical. Every repository and stream must enforce scope. Consider RLS after proving transaction and pooling behavior, and separate databases only when tenancy requirements justify them.

[Related architecture](../architecture/DATABASE-DESIGN.md).
