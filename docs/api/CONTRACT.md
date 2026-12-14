# Initial REST and SSE contract

This contract design precedes implementation and generated OpenAPI.

| Method and path | Input and success |
| --- | --- |
| GET /api/v1/workspaces/{workspaceId}/workflows | Cursor and limit. 200 with items and nextCursor. |
| POST /api/v1/workspaces/{workspaceId}/workflows | Name. 201 with workflow ID and initial draft revision. |
| PUT /api/v1/workspaces/{workspaceId}/workflows/{id}/draft | Expected revision and complete graph. 200 with new revision and validation diagnostics. |
| POST /api/v1/workspaces/{workspaceId}/workflows/{id}/versions | Expected revision. 201 with immutable version ID and number. |
| POST /api/v1/workspaces/{workspaceId}/workflows/{id}/runs | Source is published version ID or draft revision, plus input and Idempotency-Key. 202 with run ID and status URL. |
| POST /api/v1/webhooks/{triggerId} | Signed raw body and delivery identity. 202 with accepted run ID. |
| GET /api/v1/workspaces/{workspaceId}/runs | Filters for workflow and state, cursor and limit. 200 with summaries. |
| GET /api/v1/workspaces/{workspaceId}/runs/{runId} | 200 with run snapshot including lastEventSequence and bounded step summaries. |
| POST /api/v1/workspaces/{workspaceId}/runs/{runId}/cancel | 202 while cancelling. 200 for an already-cancelled run. 409 for other terminal states. |
| GET /api/v1/workspaces/{workspaceId}/runs/{runId}/events | SSE with Last-Event-ID or initial after cursor. |

Graph nodes carry ID, type, contract version, config and editor position. Edges carry source and target node and port IDs. Secret-typed config stores credential references. A validation diagnostic provides code, optional node or edge ID, and safe message.

SSE emits sequence as id, event type and sanitized JSON with run ID, timestamp, optional step ID and transition metadata. Replay strictly after the cursor, then poll persisted events in ordered batches. PostgreSQL is the replay source. Each fetch checks membership. Use heartbeat comments and bounded output buffering. On expired cursor emit reset and close, so the client gets a fresh run snapshot and resumes from its lastEventSequence. Deduplicate rendered events by sequence.
