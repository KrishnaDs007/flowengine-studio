# State machines

| Entity | Transitions |
| --- | --- |
| Workflow | Draft → published through immutable version creation. A draft can continue alongside a published version. Archive stops future admissions. Already-admitted runs retain their snapshot. |
| Draft-test run | admitted → running → succeeded or failed. The database enforces transition order and preserves terminal state. Dispatch is planned. |
| Run | queued → running → succeeded or failed. queued or running → cancelling → cancelled. A system deadline or exhausted retry budget can end in failed after active work settles. |
| Step | pending → ready or skipped. ready → running. running → succeeded, failed, retry_wait, or cancelled. retry_wait → ready after due time. pending, ready and retry_wait can be cancelled before claim. |

Persist reason codes for all terminal failures and cancellations. Succeeded requires every applicable branch to finish and all remaining steps to be skipped. Terminal states are immutable. Re-run creates a new run with recorded provenance. Derive UI labels such as “Waiting to retry” from these states. Treat selection as an interaction state.
