# Testing strategy

| Level | Cases |
| --- | --- |
| Vitest unit | Graph validity and ordering, branch and join resolution, retry rules, auth policy, redaction and state transitions |
| React Testing Library | Forms, theme persistence, inspector validation, dialog focus and keyboard node actions |
| Supertest + real PostgreSQL and Redis | Tenant isolation, CAS revisions, outbox duplicate dispatch, queue rebuild, lease expiry, concurrent claims, webhook replay and session revocation |
| Playwright | Sign-in, edit, test, publish, trigger, monitor, reconnect and cancel. Exercise both themes and narrow layouts. |
| Operational | Provider timeout after side effect, SSE proxy buffering, limits, backup restore, staged deploy and worker drain |

Stub external providers with deterministic outcomes. Mock clocks for state machine unit cases and exercise real time and transactions in integration. In CI run static and unit checks first, isolated integration services next and representative E2E before release.
