# Initial REST and SSE contract

## Organization discovery

`GET /api/v1/organizations` requires an active session and returns 200 with `items` and `nextCursor`. Each item contains `organizationId`, `organizationName` and the membership's `createdAt`. An organization membership is visible even when the user has no workspace grants there.

The default limit is 25 and the accepted range is 1 to 100. Pass `nextCursor` as `cursor` to continue newest-first by membership creation time and organization ID. Invalid pagination returns 400.

`GET /api/v1/organizations/{organizationId}` returns the same fields for a single organization and disables caching. It requires an active session and a current organization membership. A malformed ID returns 400. A missing or inaccessible organization returns 404.

`GET /api/v1/organizations/{organizationId}/workspaces` uses the workspace discovery response and pagination, scoped to one organization. An organization member without workspace grants receives an empty page. A missing or inaccessible organization returns 404.

## Workspace discovery

`GET /api/v1/workspaces` requires an active session. It returns 200 with `items` and `nextCursor`. Each item contains the workspace and organization IDs and names, the caller's workspace role, and `createdAt` for the membership grant. Only current grants for the authenticated user are included.

The default limit is 25 and the accepted range is 1 to 100. Pass `nextCursor` as `cursor` for the next page. Workspaces are ordered by grant time and workspace ID, newest first. Invalid pagination returns 400.

`GET /api/v1/workspaces/{workspaceId}` returns the workspace fields, the caller's current role and a `permissions` array of allowed action names. It requires an active session, returns 400 for a malformed ID, and returns 404 for a workspace the caller cannot access. Clients can use the permissions to render controls. Protected API requests still check the current grant.

## Workspace membership

Membership routes require an active session and the workspace admin role. Mutations also require the trusted browser origin. The target of a grant must already belong to the workspace's organization. Each successful change commits with its audit event.

| Method and path | Input and success |
| --- | --- |
| GET /api/v1/organizations/{organizationId}/workspaces/{workspaceId}/memberships | Optional `limit` and `cursor`. Returns 200 with `items` and `nextCursor`. Each item contains `userId`, `role` and `createdAt`. |
| POST /api/v1/organizations/{organizationId}/workspaces/{workspaceId}/memberships | JSON with `userId` and a `role` of `admin`, `editor` or `operator`. Returns 201 with `userId` and `role`. |
| PATCH /api/v1/organizations/{organizationId}/workspaces/{workspaceId}/memberships/{userId} | JSON with the new `role`. Returns 200 with `userId` and `role`. |
| DELETE /api/v1/organizations/{organizationId}/workspaces/{workspaceId}/memberships/{userId} | Returns 204 after removing the workspace grant. |

An existing grant returns 409 on POST. Requesting the current role or trying to demote or remove the last workspace admin returns 409. A missing organization membership on POST or a missing workspace grant on PATCH or DELETE returns 404. A workspace outside the actor's visible scope returns 404.

Membership pages are newest-first, with user ID breaking timestamp ties. The default limit is 25 and the accepted range is 1 to 100. A null cursor marks the last page. Invalid pagination returns 400.

## Workspace audit history

`GET /api/v1/organizations/{organizationId}/workspaces/{workspaceId}/audit-events` requires an active session and the workspace admin role. It returns 200 with `items` and `nextCursor`. Each event contains its ID, actor user ID, action, target type and ID, request ID, and creation timestamp.

The default limit is 25 and the accepted range is 1 to 100. Pass the previous response's `nextCursor` as `cursor` to continue newest-first. A null cursor marks the last page. Invalid pagination returns 400. Audit and membership cursors preserve PostgreSQL timestamp precision. List responses use UTC timestamps with six fractional digits.

Use the optional `action` query parameter to filter by one recorded action, such as `membership.role_changed`. Keep the same filter when following `nextCursor`, and start from the first page when changing filters. Unknown or repeated action values return 400.

Use `actorUserId` to filter by the UUID of the user who performed the action. It can be combined with `action`. A valid actor ID with no matching events returns an empty page. Malformed or repeated actor IDs return 400.

Use `requestId` to find audit events associated with a server-generated request UUID. It can be combined with `action` and `actorUserId`. A valid request ID with no matching events returns an empty page. Malformed or repeated request IDs return 400.

Use `from` (inclusive) and `before` (exclusive) to restrict the event creation time. Either bound can be omitted. Supply UTC timestamps ending in `Z`, with seconds and up to six fractional digits. When both are present, `from` must precede `before`. Invalid or repeated bounds return 400. Keep the same bounds and other filters when following a cursor.

Use `targetId` to find events for the UUID of the affected record, such as the user whose workspace role changed. It combines with the other filters. A valid target ID with no matching events returns an empty page. Malformed or repeated target IDs return 400.

Use `targetType` to filter by the kind of record affected. Supported values are `user`, `credential`, and `workflow`. It can be used with `targetId` and the other filters. Unknown or repeated target types return 400.

`GET /api/v1/organizations/{organizationId}/workspaces/{workspaceId}/audit-events/{eventId}` returns one event with the same fields as a list item. It requires the workspace admin role, disables caching, and returns 404 when the event does not exist in the authorized workspace. A malformed event ID returns 400.

Audit event responses include `previousRole` and `newRole`. New membership role-change events populate both fields. Earlier role-change events and other actions return null for both.

Every audit read checks the current workspace grant, including requests with a previously issued cursor. A current member without audit permission receives 403. A revoked grant returns 404.

Audit reads return events only from the workspace in the URL, even when the caller administers multiple workspaces in the same organization.

## Workflow drafts

`GET /api/v1/organizations/{organizationId}/workspaces/{workspaceId}/workflows` requires an active session and an editor or operator grant in that workspace. It returns `items` and `nextCursor`. Each summary includes `workflowId`, `name`, `revision`, and `createdAt`. The default limit is 25 and the accepted range is 1 to 100. Pass `nextCursor` as `cursor` to continue newest-first by creation time and workflow ID. The response disables caching.

Creating, reading, and saving a draft require an active session and the workspace editor role. Creation and saves require the trusted browser origin. Successful responses disable caching. A missing draft or a draft outside the requested workspace returns 404.

| Method and path | Input and success |
| --- | --- |
| POST /api/v1/organizations/{organizationId}/workspaces/{workspaceId}/workflows | JSON with a nonblank `name`. Returns 201 with `workflowId`, the trimmed `name`, `revision` set to 1, and an empty `graph` with `nodes` and `edges` arrays. |
| GET /api/v1/organizations/{organizationId}/workspaces/{workspaceId}/workflows/{workflowId}/draft | Returns 200 with the same fields. |
| PUT /api/v1/organizations/{organizationId}/workspaces/{workspaceId}/workflows/{workflowId}/draft | JSON with `expectedRevision` and the replacement `graph`. Returns 200 with the updated draft, incremented revision, and `diagnostics`. A revision conflict returns 409. |

Saves require a positive integer revision and a graph object with `nodes` and `edges` arrays. Invalid request shapes return 400. A rejected save leaves the stored graph and revision intact. Graph diagnostics are advisory and allow editors to save incomplete drafts.

Graphs may contain up to 100 nodes and 500 edges, and their complete serialized UTF-8 JSON may use up to 64 KiB (65,536 bytes). Draft saves above any limit return 413. Publishing a stored draft above a limit returns 422. Such drafts can still be read and replaced with a graph within the limits.

Nodes and edges use nonblank string IDs unique within their respective arrays. Edges refer to nodes through `sourceNodeId` and `targetNodeId`. The save returns diagnostics for malformed entries, duplicate IDs, missing endpoints, directed cycles, and trigger and node-contract violations. Each diagnostic has a `code`, a safe `message`, and a `nodeId` or `edgeId` where available. A graph with no issues returns an empty array.

The initial node types are `trigger.manual` and `output.result`, both with numeric `contractVersion` 1 and an object-valued `config`. Edges name an output on the source node through `sourcePortId` and an input on the target node through `targetPortId`. Port IDs are case-sensitive and types must match. Draft saves report unknown ports, incompatible types, and nodes unreachable from the trigger through compatible connections. A publishable graph has exactly one trigger and no incoming edges to that trigger. Additional node types are planned.

| Node type | Inputs | Outputs |
| --- | --- | --- |
| `trigger.manual` | None | `payload` (JSON), `requestId` (string) |
| `output.result` | `value` (JSON), `label` (string) | None |

## Workflow publishing

`GET /api/v1/organizations/{organizationId}/workspaces/{workspaceId}/workflows/{workflowId}/draft/validation` requires an active editor or operator grant and returns `workflowId`, `revision`, `publishable`, and `diagnostics`. It uses the same graph checks as publishing and disables caching. It performs no writes. A missing or out-of-scope draft returns 404.

`POST /api/v1/organizations/{organizationId}/workspaces/{workspaceId}/workflows/{workflowId}/versions` requires a workspace operator, an active session, and the trusted browser origin. Send `expectedRevision` to publish that draft as a new immutable version. Success returns 201 with `versionId`, `number`, and `sourceDraftRevision`. A missing scoped draft returns 404, a stale revision returns 409, and a graph with diagnostics returns 422. The version and its audit event commit together.

`GET /api/v1/organizations/{organizationId}/workspaces/{workspaceId}/workflows/{workflowId}/versions/{versionId}` requires an active editor or operator grant. It returns 200 with the published `graph`, `workflowId`, `versionId`, `number`, `sourceDraftRevision`, and UTC `publishedAt`. Responses disable caching. A missing or out-of-scope version returns 404.

`GET /api/v1/organizations/{organizationId}/workspaces/{workspaceId}/workflows/{workflowId}/versions` requires the same grant and returns `items` and `nextCursor`. Each summary contains `workflowId`, `versionId`, `number`, `sourceDraftRevision`, and `publishedAt`. Results are ordered by descending version number. The default limit is 25, with a range of 1 to 100. Pass `nextCursor` as `cursor` to request older versions. A workflow without matching versions returns an empty page. A missing or out-of-scope workflow returns 404.

## Draft-test admission

`POST /api/v1/organizations/{organizationId}/workspaces/{workspaceId}/workflows/{workflowId}/draft-test-runs` requires an active workspace editor session and the trusted browser origin. Send a positive integer `expectedRevision` and one `Idempotency-Key` header of 1 to 128 printable ASCII characters excluding spaces. The route returns 201 with `runId` and `sourceDraftRevision`, and disables caching. An authorized retry with the same key and revision returns the original response.

Invalid requests return 400, an out-of-scope or missing workflow returns 404, a stale revision or key reuse for a different revision returns 409, and a draft that fails validation returns 422. Admission persists a private snapshot and its run record.

`GET /api/v1/organizations/{organizationId}/workspaces/{workspaceId}/workflows/{workflowId}/draft-test-runs/{runId}` returns 200 with `runId`, `workflowId`, `sourceDraftRevision`, `admittedAt`, `status`, `startedAt`, `finishedAt`, and `failureCode`. Timestamps are UTC. Start and finish times are null until the corresponding transition, and the failure code is null unless the run failed. The status is `admitted`, `running`, `succeeded`, or `failed`. The worker evaluates the initial manual-trigger and result-output contracts and records terminal status.

The route requires the requesting user's active session and current workspace editor grant, and disables caching. Invalid IDs return 400. A missing run, a run belonging to a different requester, or a run outside the requested workflow scope returns 404.

`GET /api/v1/organizations/{organizationId}/workspaces/{workspaceId}/workflows/{workflowId}/draft-test-runs/{runId}/steps` uses the same access rules and returns `items` in execution order. Each completed step includes `position`, `nodeId`, `nodeType`, `contractVersion`, and UTC `completedAt`. An authorized run with no completed steps returns an empty list. Responses disable caching.

## Planned workflow and run routes

| Method and path | Input and success |
| --- | --- |
| POST /api/v1/workspaces/{workspaceId}/workflows/{id}/runs | Source is published version ID or draft revision, plus input and Idempotency-Key. 202 with run ID and status URL. |
| POST /api/v1/webhooks/{triggerId} | Signed raw body and delivery identity. 202 with accepted run ID. |
| GET /api/v1/workspaces/{workspaceId}/runs | Filters for workflow and state, cursor and limit. 200 with summaries. |
| GET /api/v1/workspaces/{workspaceId}/runs/{runId} | 200 with run snapshot including lastEventSequence and bounded step summaries. |
| POST /api/v1/workspaces/{workspaceId}/runs/{runId}/cancel | 202 while cancelling. 200 for an already-cancelled run. 409 for other terminal states. |
| GET /api/v1/workspaces/{workspaceId}/runs/{runId}/events | SSE with Last-Event-ID or initial after cursor. |

Graph nodes carry ID, type, contract version, config and editor position. Edges carry source and target node and port IDs. Secret-typed config stores credential references. A validation diagnostic provides code, optional node or edge ID, and safe message.

SSE emits sequence as id, event type and sanitized JSON with run ID, timestamp, optional step ID and transition metadata. Replay strictly after the cursor, then poll persisted events in ordered batches. PostgreSQL is the replay source. Each fetch checks membership. Use heartbeat comments and bounded output buffering. On expired cursor emit reset and close, so the client gets a fresh run snapshot and resumes from its lastEventSequence. Deduplicate rendered events by sequence.
