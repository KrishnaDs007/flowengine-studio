# ADR 0007 — Multi-tenancy

Status: Proposed for Phase 0 review.

## Decision

Use shared PostgreSQL tables with organization and workspace scoping, explicit authorization and scoped foreign keys.

The Phase 2 schema gives each user at most one membership per organization and one role grant per workspace. A grant requires membership in the workspace's organization. Removing the organization membership deletes its workspace grants.

The initial application permission policy follows the product requirements. Admins manage memberships and credentials and read audit metadata. Editors edit and test drafts. Operators publish workflows, read runs and cancel runs. Each action requires its explicit role and a grant for the same organization, workspace and authenticated user. Roles have no implicit hierarchy. The API's PostgreSQL provider queries the grant using all three identifiers. A NestJS guard enforces this policy on decorated handlers after session authentication. Stream enforcement is planned.

## Trade-offs and consequences

Workspace audit records use a composite organization and workspace key. The actor references the user so that membership revocation preserves the historical record. The API writer uses the scope and permission established by the route guard and appends an allowlisted action, target type and ID, and server-generated request ID. Workspace mutation handlers use `runMutation` to execute their scoped SQL and append the audit row on one PostgreSQL connection. The handler derives the target ID from the mutation result. Either write failing rolls back both. Production mutation handlers, append-only database privileges and retention operations are planned.

This keeps early operations economical. Every repository and stream must enforce scope. Consider RLS after proving transaction and pooling behavior, and separate databases only when tenancy requirements justify them.

[Related architecture](../architecture/DATABASE-DESIGN.md).
