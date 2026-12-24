# ADR 0007 — Multi-tenancy

Status: Proposed for Phase 0 review.

## Decision

Use shared PostgreSQL tables with organization and workspace scoping, explicit authorization and scoped foreign keys.

The Phase 2 schema gives each user at most one membership per organization and one role grant per workspace. A grant requires membership in the workspace's organization. Removing the organization membership deletes its workspace grants.

The initial application permission policy follows the product requirements. Admins manage memberships and credentials and read audit metadata. Editors edit and test drafts. Operators publish workflows, read runs and cancel runs. Each action requires its explicit role and a grant for the same organization, workspace and authenticated user. Roles have no implicit hierarchy. The API's PostgreSQL provider queries the grant using all three identifiers. A NestJS guard enforces this policy on decorated handlers. Production session authentication, stream enforcement and recording audit events are planned.

## Trade-offs and consequences

This keeps early operations economical. Every repository and stream must enforce scope. Consider RLS after proving transaction and pooling behavior, and separate databases only when tenancy requirements justify them.

[Related architecture](../architecture/DATABASE-DESIGN.md).
