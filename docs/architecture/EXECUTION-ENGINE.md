# Durable execution engine

## Admission and scheduling

Draft-test admission records a pending dispatch in PostgreSQL in the same transaction as the run and snapshot. Each run has one outbox row. The relay leases batches of up to 25 admitted runs, then publishes their IDs to a dedicated Redis queue. It acknowledges accepted jobs using the lease token. Expired leases can be retried, and stable job IDs deduplicate retries while the Redis job is retained.

The draft-test consumer claims an admitted run, reads its scoped immutable snapshot, evaluates the supported contracts, and commits the terminal state in one short PostgreSQL transaction. The manual trigger supplies a null payload and the run ID as its draft-test correlation value. Result nodes expose connected values as the internal BullMQ result. Unsupported snapshots record `INVALID_DRAFT_SNAPSHOT`. Duplicate deliveries skip runs that have left the admitted state.

Each relay invocation also checks up to 25 previously dispatched runs that are still admitted. Checks begin 60 seconds after dispatch and repeat at least 60 seconds apart as the relay runs. If Redis has lost a job, the relay recreates it using the same job ID. PostgreSQL retains the original dispatch timestamp and terminal runs are excluded.

Successful draft tests commit one completed step record per executed node in the same transaction as the terminal state. Records carry execution order, node identity, contract version, and completion time. Invalid snapshots produce no completed steps. Step attempts, output persistence, and external calls are planned.

Validate DAG, exactly one trigger per MVP graph, compatible typed ports, supported node contract versions, bounded payloads and node count, and reachable nodes on publish or draft test. Resolve the current published version at trigger admission. The scheduler persists each occurrence with a unique trigger and UTC instant. Webhooks dedupe provider delivery IDs. Manual requests use a scoped idempotency key and request fingerprint. Persist run, step records and dispatch intent together. Return the run ID after commit.

Queue messages contain a step ID and dispatch generation. The outbox relay leases due rows, publishes with a deterministic job ID per generation, then marks dispatched. A crash between publish and acknowledgment can produce duplicates. A DB reconciler reissues stale ready work with a new dispatch generation even if Redis lost an acknowledged job. PostgreSQL availability timestamps drive retry and delay wakeups.

## Claims and outcomes

Workers claim only ready steps, with a DB lease and increasing fence. Apply shared per-tenant and per-run concurrency limits from durable state, with a bounded local worker pool. Heartbeats extend current leases. Workers check cancellation and deadlines before side effects, honor abort signals, and commit only if their fence still owns the step. Rotate or revoke old attempts during recovery. A run lock serializes terminalization, cancellation and dependency scheduling.

Persist input references, node contract version, duration, output reference or sanitized failure and retry eligibility. Resolve credential references at call time under workspace scope. Retries use bounded exponential backoff with jitter and attempt and run deadlines. Delay nodes set a due time and release the worker. Join waits until all incoming edges resolve, then runs if at least one edge activated and required inputs are present. Otherwise skip for no active path or fail validation for missing required inputs on an active path. An unhandled node failure stops new dispatch and requests cancellation of active siblings before terminalizing the run.

## Failure handling

| Failure | Recovery |
| --- | --- |
| Redis outage or data loss | Preserve accepted runs in PostgreSQL. Resume relay and reconcile stale ready work after recovery. |
| Worker exits or lease expires | Re-drive eligible work with a new fence. Late DB writes from the old worker are rejected. |
| Provider timeout after possible side effect | Reuse a stable per-step provider idempotency key where supported. For ambiguous non-idempotent effects, fail with unknown outcome for operator review. |
| Cancel races with completion | Serialize DB transitions. After cancellation commits, block new claims and allow bounded cooperative shutdown. Prior external effects can still exist. |
| Browser disconnects | Resume from persisted sequence or refetch run snapshot when the cursor has expired. |

External calls have at-least-once risk. Fencing protects database state and does not prevent duplicate provider actions. Test lost acknowledgments, database restart, expired leases, simultaneous completions, provider uncertainty and Redis rebuild using real services.
