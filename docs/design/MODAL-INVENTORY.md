# Dialog inventory

| Interaction | Proposed treatment |
| --- | --- |
| Publish revision | Dialog shows validation results, revision and pending state. Return focus to Publish. |
| Cancel active run | Dialog identifies the run and pending cancellation. Default focus returns to the invoking control on dismiss. |
| Rotate or revoke credential | Dialog names the affected credential and explains impact on future calls. Never re-render the previous value. |
| Delete a canvas selection | Prefer inline undo where viable. Use a confirmation only for irreversible actions. |
| Edit node and view logs | Inspector and run timeline keep workflow context visible. |

Provide descriptive titles, escape dismissal where applicable, focus containment and a trigger focus return.
