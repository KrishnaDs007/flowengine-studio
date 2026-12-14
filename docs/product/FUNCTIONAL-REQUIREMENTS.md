# Functional requirements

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
