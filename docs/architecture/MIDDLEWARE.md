# Middleware and request flow

The NestJS API assigns each response a server-generated request ID, including liveness and routing errors. The global exception filter returns a safe JSON error with the same request ID. On response completion, the API emits a JSON log with event, requestId, method, statusCode, and durationMs. The middleware registers before body parsing so rejected JSON requests are logged too. Request headers, URLs, query strings, and bodies are excluded from the log.

| Boundary | Planned responsibility |
| --- | --- |
| Gateway | Route browser, API, and SSE requests on the same origin. Preserve request identity and avoid buffering event streams. |
| Guards | Resolve the session, enforce tenant scope, and apply role policies. Authenticate public webhooks through their own signature and replay checks. |
| Validation and errors | Validate request shapes before domain services run. Add field errors when request schemas are introduced. |
| SSE | Authorize the workspace on connection and during replay and streaming. Keep replay cursors scoped to the authorized run. |
| Worker egress | Apply destination and timeout policy before external calls. Resolve credentials only in the authorized execution context. |

Keep business rules in domain services and enforce scoped access at the repository boundary. Use the [threat model](SECURITY.md) and [API conventions](../api/API-CONVENTIONS.md) when implementing each control.
