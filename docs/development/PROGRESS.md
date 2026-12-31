# Project progress

## Phase 0 · 2026-12-08

The audit found `main` at `b52bed7`, the only commit, aligned with the local `origin/main` tracking ref. Git tracked README.md and .gitignore. The working tree already contained modified README.md and untracked AGENTS.md, Indus design system and tokens, Figma references and Indus ADR. No app source, manifests, lockfile, migrations, containers or CI were present.

Phase 0 adds the MVP scope, architecture, threat model, execution and API contracts, roadmap and proposed ADRs. Canva content was readable for 16 pages. Figma MCP page metadata hit the Starter rate limit and the public fetch did not expose the file. The design inventory preserves prior node IDs and flags unverified coverage. Existing gitignore handles local dotenv files and excludes the example from the ignore rule.

The architecture and version choices are proposals for user review. Documentation review is complete. Local stack and package compatibility remain to be exercised in Phase 1. See [roadmap](ROADMAP.md).

## Setup Task 01 · pnpm workspace and Turborepo

**Status** · Merged in a7798d2

The private root manifest pins pnpm 11.25.0 and Turbo 2.11.14. Use Node 24.22.3 from .node-version for the recommended toolchain. The manifest also supports Node 26.14.0 and later 26.x releases. Workspace discovery covers apps/* and packages/*. Build tasks run after their workspace dependency builds.

Verified on Windows with pnpm.cmd install --offline --frozen-lockfile, pnpm.cmd list -r --depth -1, pnpm.cmd exec turbo ls, and pnpm.cmd run build. An isolated copy with a temporary workspace package verified discovery via Turbo's JSON dry run and executed one build successfully. The actual workspace has no application packages yet. Linux execution remains for a later CI task.

Proposed commit: chore: initialize pnpm workspace and turborepo

Task 02 establishes EditorConfig and essential repository ignore and formatting conventions. The broader setup adds a separately managed Python service via uv in later tasks. NestJS and the TypeScript worker retain core business and execution responsibilities.

## Setup Task 02 · Repository development standards

**Status** · Merged in 4b275fc

Added EditorConfig for UTF-8, LF, and two-space indentation with four spaces for Python. Markdown retains trailing spaces for hard line breaks. Extended Git ignores for local editor files, Python virtual environments, bytecode and tool caches.

Dependencies introduced: none. Verification uses `git check-ignore --no-index`, `git diff --check`, and the workspace build smoke check. EditorConfig settings take effect in editors that support them.

Proposed commit: chore: configure repository development standards

Task 03 initializes the Python workspace with uv separately from FastAPI.

## Setup Task 03 · Python workspace with uv

**Status** · Merged in 17eef7e

The independent project in `apps/ai-service` pins CPython 3.12.14 and uv 0.9.26. It has no Python package dependencies or service code.

Verified `uv lock`, `uv sync --locked` and `uv run --locked python --version` via an equivalent Python version assertion on Windows using the bundled CPython interpreter and a temporary uv install. The project virtual environment is ignored by Git.

Proposed commit: chore: initialize python workspace with uv

Task 04 initializes the minimal Next.js web application.

## Setup Task 04 · Next.js web application

**Status** · Merged

`@flowengine/web` contains one static App Router page and strict TypeScript. Next.js 16.5.1, React and React DOM 19.3.1, TypeScript 5.9.3, and matching type packages are pinned in the workspace lockfile.

Verified a frozen install, `pnpm --filter @flowengine/web run typecheck`, `pnpm run build`, and development startup on Windows. The browser rendered the product title and tagline.

Proposed commit: feat: initialize nextjs web application

Task 05 initializes the NestJS API separately.

## Repository documentation and guidelines

**Status** · Ready for review

Simplified the public README, documented branch and review rules, and organized the project docs around an index. Added the stack and component inventory, planned middleware responsibilities, and ADR index. Personal notes and drafts belong under the existing Git-ignored docs/local/ directory.

Proposed commit: docs: organized project guidelines and documentation

## Setup Task 05 · NestJS API starter

**Status** · Merged in b754c14

Added the NestJS 11.1.27 workspace package and a local GET /health endpoint for process liveness. Frozen install, API typecheck, workspace build, and the compiled server health check passed on Windows.

Proposed commit: feat: added the NestJS API starter

Task 06 adds the minimal FastAPI service separately.

## Setup Task 06 · FastAPI starter

**Status** · Committed and pushed in 763a94d

Added FastAPI 0.162.7 and Uvicorn 0.56.0 with an HTTP liveness route. Verified locked sync and a live HTTP 200 response on Windows. Separately consolidated shared product documentation and archived detailed planning notes locally.

## Setup Task 07 · Shared TypeScript settings

**Status** · Committed in 04150a9

The API and web apps extend the shared strictness, module interop, and library checking defaults in packages/typescript-config. Framework-specific compiler options stay with each app. The frozen install, both typechecks, and the workspace build passed on Windows.

## Setup Task 08 · ESLint workspace

**Status** · Committed in 8bc6668

Added pnpm run lint for the web and API TypeScript sources. ESLint 10 flat config uses the recommended JavaScript and TypeScript rules and skips generated files. The frozen install and lint passed on Windows. An inline explicit-any fixture failed with the expected rule.

## Setup Task 09 · Shared formatting

**Status** · Committed in c566221

Pinned Prettier 3.10.1. Run pnpm run format:check to check web, API, and shared package source and config. Run pnpm run format to apply the formatting. Git attributes keep those file types on LF across platforms. Frozen install, formatting, and lint checks passed on Windows.

## Setup Task 10 · Python quality checks

**Status** · Committed in 52bc9f8

From apps/ai-service, run `uv run --locked ruff check` to lint and `uv run --locked ruff format --check` to check formatting. Ruff 0.17.7 is pinned in the development dependency group. Locked sync, both checks, an unused-import example, and the production sync dry run passed on Windows.

## Setup Task 11 · API environment validation

**Status** · Committed and pushed in 6f3993e

The API validates API_PORT before startup and reads the optional repository .env through Node. The default remains port 4000 on loopback. Frozen install, formatting, lint, typecheck, build, and startup checks passed on Windows. Seven malformed or out-of-range values were rejected.

## Setup Task 12 · Workspace commands

**Status** · Committed in fe700be

Added root development and verification commands for the JavaScript workspace. Frozen install and pnpm check passed on Windows. A live development run returned HTTP 200 from both the web homepage and the API liveness endpoint on an explicit API port override.

## Setup Task 13 · Local PostgreSQL

**Status** · Committed and pushed in 8be5d23

Added PostgreSQL 17.12 to Compose with a loopback port, required local password, readiness check, and persistent volume. Parsed and checked the Compose configuration. The runtime smoke test is pending because Docker is unavailable on the Windows host and in the existing WSL distribution.

## Setup Task 14 · Local Redis

**Status** · Ready for review

Added Redis 8.12.2 to Compose with a loopback port, a PING check, a persistent append-only volume, and noeviction. Parsed and checked the Compose configuration. Runtime verification is pending because Docker is unavailable on Windows and in the existing WSL distribution.

## Workspace build and dev fix

**Status** · Ready for review

Pinned pnpm's store to the ignored workspace directory and rebuilt generated dependency links. The workspace build and checks passed, and the combined development command served the web page and API health endpoint with HTTP 200.

## Setup Task 15 · Prisma database workspace

**Status** · Ready for review

Added Prisma 7.10.1 schema validation and a read-only PostgreSQL query for connectivity. Schema validation passed on the pinned Node 24 release. The connectivity command reported the expected error against a closed local port. A successful query against PostgreSQL remains pending because no local database server is available.

## Setup Task 16 · Execution worker

**Status** · Verified on Windows

Added a standalone TypeScript worker with an idle heartbeat and SIGINT and SIGTERM shutdown handling. Frozen install, workspace checks, the production build, and startup and shutdown-handler smoke checks passed. Queue consumption is planned for the BullMQ task.

## Setup Task 17 · BullMQ queue

**Status** · Committed and pushed in 67cfd2d

Added BullMQ 5.81.6 and a smoke producer that waits for the execution worker to finish a job. Frozen install, workspace checks, build, Redis URL validation, and the unavailable-server failure check passed on Windows. A successful job run against Redis remains pending.

## Setup Task 18 · TypeScript unit tests

**Status** · Committed and pushed in 8dc7eef

Added a root Vitest command and seven unit tests for the worker Redis configuration. The tests cover loopback defaults, TLS, IPv6, credentials, database selection, and errors that omit the input URL. The tests run without Redis.

## Setup Task 19 · Python tests

**Status** · Committed and pushed in edf5faf

Added pytest and HTTPX2 as development dependencies. Two FastAPI liveness tests passed on Python 3.12.14. Ruff lint and formatting passed, and a production sync dry run confirmed the test dependencies were excluded.

## Setup Task 20 · API integration tests

**Status** · Committed and pushed in 68bd177

Added Supertest coverage for the compiled NestJS module. Both health endpoint integration tests and all seven TypeScript unit tests passed. Scoped the Prettier glob to the JavaScript workspace after a Python cache directory caused a scan failure. The workspace checks passed after the change.

## Setup Task 21 · Playwright smoke tests

**Status** · Committed and pushed in 917e296

Added pnpm run test:e2e with Playwright 1.66.0. The command builds and starts the web and API services on loopback. Chromium rendered the homepage and the API returned HTTP 200 with its liveness response. Both smoke tests, all seven TypeScript unit tests, and workspace checks passed on Windows.

## Setup Task 22 · JavaScript checks in GitHub Actions

**Status** · Committed and pushed in 5abd552

Added the Ubuntu workflow for pull requests and pushes to main. It installs the pinned Node and pnpm releases, runs workspace checks, unit and API integration tests, and builds the workspace for the Chromium smoke tests. Actionlint and local checks passed. The [hosted Ubuntu run](https://github.com/KrishnaDs007/flowengine-studio/actions/runs/50247118172) passed on PR #10.

## Setup Task 23 · Python checks in GitHub Actions

**Status** · Committed and pushed in dae506f

Added the Ubuntu workflow for the FastAPI service. It uses the pinned Python and uv versions and runs a locked sync, Ruff lint and formatting checks, and pytest. Actionlint and local checks passed. The [hosted Ubuntu run](https://github.com/KrishnaDs007/flowengine-studio/actions/runs/50248522405) passed.

## Setup Task 24 · Infrastructure integration checks

**Status** · Committed and pushed in 02273b9

Added a GitHub Actions job that starts PostgreSQL and Redis with Compose, checks Prisma connectivity, runs a BullMQ smoke job against the worker, and removes the CI containers and volumes. Actionlint and the embedded Bash syntax check passed. The [hosted Ubuntu run](https://github.com/KrishnaDs007/flowengine-studio/actions/runs/50249163535) passed the PostgreSQL and Redis checks.

## Setup Task 25 · Local development guide

**Status** · Ready for review

Replaced planning-era installation recommendations with the pinned tool versions and current commands for the web app, API, FastAPI, PostgreSQL, Redis, and the execution worker. Collected the local checks and linked their GitHub Actions workflows.

## Phase 2 · API request IDs

**Status** · Committed and pushed in fe00477

Added server-generated request IDs to NestJS responses. HTTP integration tests verified distinct UUIDs on a successful liveness request and a 404 response, including a request with a client-supplied ID.

## Phase 2 · API error responses

**Status** · Committed and pushed in 64ac22f

Added a global HTTP exception filter that preserves status codes and correlates JSON errors with the response request ID. Integration tests verified liveness, request IDs, and safe 400, 404, and 500 responses.

## Phase 2 · Structured API request logs

**Status** · Committed and pushed in 59675b4

Added JSON completion logs with the request ID, HTTP method, status code, and duration. An integration test covered a rejected JSON request, and a live check matched the production console log to the response header. Workspace checks passed.

## Phase 2 · API request validation

**Status** · Committed and pushed in 5ddc022

Added global validation for API DTOs. The integration suite verified that valid input reaches its controller and invalid or undeclared fields return a correlated HTTP 400 response. Frozen install and workspace checks passed.

## Phase 2 · API route versioning

**Status** · Committed and pushed in 17555b7

Enabled NestJS URI versioning under /api/v1. The liveness route remains available at /health. Integration tests exercise a versioned route and verify that unsupported and unversioned URLs return 404.

## Phase 2 · Initial identity schema

**Status** · Committed and pushed in 19d5ab6

Added Prisma models for users and external identities, a generated PostgreSQL migration, and a migration command. Prisma schema validation and local SQL assertions passed. The [hosted infrastructure workflow](https://github.com/KrishnaDs007/flowengine-studio/actions/runs/51527151699) passed the migration and constraint checks on PostgreSQL 17.

## Phase 2 · Session persistence

**Status** · Committed and pushed in 2ffe531 and ed0a731

Added the session table, unique token hashes, expiry and revocation timestamps, and indexes by user and expiry. Matched the test fixture's timestamp precision to the session column. The [hosted PostgreSQL 17 workflow](https://github.com/KrishnaDs007/flowengine-studio/actions/runs/51528190848) passed both migrations and their SQL assertions.

## Phase 2 · Organization and workspace persistence

**Status** · Committed and pushed in a8f16a2

Added organization and workspace tables and a composite key for future workspace-scoped foreign keys. Verified that PostgreSQL rejects orphan workspaces and restricts deletion of an organization that still has workspaces. The [hosted PostgreSQL workflow](https://github.com/KrishnaDs007/flowengine-studio/actions/runs/51528620803) passed all three migrations and SQL fixtures.

## Phase 2 · Membership and role persistence

**Status** · Committed and pushed in 1bfc450

Added organization memberships and workspace grants for admin, editor and operator. SQL checks verified that PostgreSQL rejects cross-organization grants, grants without organization membership, duplicate grants and invalid roles. Removing organization membership revoked its workspace grants. The [hosted PostgreSQL workflow](https://github.com/KrishnaDs007/flowengine-studio/actions/runs/51529174838) passed all four migrations and SQL fixtures.

## Phase 2 · Workspace permission policy

**Status** · Committed and pushed in 2b1593a

Added explicit workspace permissions for admin, editor and operator. The policy requires a grant for the same organization, workspace and authenticated user. Unit tests covered role and action combinations and rejected missing or mismatched grants. JavaScript, Python and infrastructure checks passed on [PR #14](https://github.com/KrishnaDs007/flowengine-studio/pull/14).

## Phase 2 · Tenant-scoped workspace grant lookup

**Status** · Committed and pushed in bfe3890

Added a parameterized PostgreSQL lookup keyed by organization, workspace and user. A local database check verified matching grants, isolation between two tenants and grant removal after membership revocation. JavaScript, Python and infrastructure CI passed on [PR #14](https://github.com/KrishnaDs007/flowengine-studio/pull/14).

## Phase 2 · API PostgreSQL connection provider

**Status** · Committed and pushed in 2687186

Registered a shared, lazy PostgreSQL pool in the API and connected it to the workspace grant lookup. Verified that liveness still works without database configuration. The [hosted PostgreSQL integration test](https://github.com/KrishnaDs007/flowengine-studio/actions/runs/51531300654) queried the live database through the API provider and verified pool shutdown. JavaScript and Python CI also passed.

## Phase 2 · Workspace permission guard

**Status** · Committed and pushed in 5ae430a

Added an opt-in NestJS guard and route decorator that check the authenticated actor, requested workspace scope and current role before the controller runs. HTTP tests exercised allowed, unauthenticated, malformed, out-of-scope and forbidden requests. JavaScript, Python and infrastructure CI passed on [PR #14](https://github.com/KrishnaDs007/flowengine-studio/pull/14).

## Phase 2 · Server-side session authentication

**Status** · Committed and pushed in 4fdf8ab

Added a NestJS guard that resolves an authenticated user from an active PostgreSQL session and runs before workspace permission checks. HTTP tests covered missing, malformed, duplicate and unknown cookies. The [hosted PostgreSQL workflow](https://github.com/KrishnaDs007/flowengine-studio/actions/runs/51532343889) passed the provider and active, expired and revoked session checks.

## Phase 2 · Session issuance

**Status** · Committed and pushed in ed3cc69

Added an issuance service for a server-verified user. It persists the token hash before returning a secure cookie with an eight-hour expiry. The [hosted PostgreSQL workflow](https://github.com/KrishnaDs007/flowengine-studio/actions/runs/51532989255) passed the live issuance, expiration and revocation checks.

## Phase 2 · OIDC login callback

**Status** · Committed and pushed in aa0e13d

Added login and callback routes with a browser-bound PKCE flow. The callback verified an ID token, resolved the linked local identity by issuer and subject and issued its session. HTTP integration tests used a simulated provider and signed ID tokens. Hosted Python and [infrastructure CI](https://github.com/KrishnaDs007/flowengine-studio/actions/runs/51534650462) passed. Live provider verification and CSRF enforcement for browser mutations are pending.

## Phase 2 · First-login identity enrollment

**Status** · Committed and pushed in 98c8ebb

Added enrollment by verified issuer and subject with one atomic insert for the user and identity. A conflict reuses the winning account and rolls back the competing insert. The [hosted PostgreSQL run](https://github.com/KrishnaDs007/flowengine-studio/actions/runs/51535139156) verified that concurrent enrollment created one account and identity with no tenant grants. Hosted Python checks also passed.

## Phase 2 · CSRF protection for browser mutations

**Status** · Committed and pushed in e7e3234

Added an origin check to the shared session guard for mutation requests. HTTP tests verified same-origin requests succeed, foreign or missing origins are rejected before database access, and invalid origin configuration blocks mutations while protected reads remain available. Hosted Python and [infrastructure CI](https://github.com/KrishnaDs007/flowengine-studio/actions/runs/51537721763) passed.

## Phase 2 · Logout and server-side session revocation

**Status** · Committed and pushed in 0176850

Added a protected logout endpoint that revokes the current session before expiring its cookie. HTTP checks covered unauthenticated and cross-origin requests, revoked-cookie replay and a failed update. The [hosted PostgreSQL workflow](https://github.com/KrishnaDs007/flowengine-studio/actions/runs/51552665717) verified that logout revoked only the selected session. Hosted Python checks also passed.

## Phase 2 · Session rotation after login

**Status** · Committed and pushed in 54b77a8

Added atomic rotation of the previous browser session after verified login. The [hosted PostgreSQL workflow](https://github.com/KrishnaDs007/flowengine-studio/actions/runs/51553124924) passed the live rotation check for account switching, scope and rollback when replacement issuance fails. Hosted Python checks also passed.

## Phase 2 · Workspace audit persistence

**Status** · Committed and pushed in b52517b

Added a workspace-scoped audit events table with actor, action, target and request correlation metadata. The [hosted PostgreSQL workflow](https://github.com/KrishnaDs007/flowengine-studio/actions/runs/51554000941) applied the migration and passed the audit SQL checks for scope and record retention after membership removal.

## Phase 2 · API workspace audit writer

**Status** · Committed and pushed in bd509b6

Added an injectable writer that binds the authorized workspace, actor, permitted action and server request ID in a parameterized PostgreSQL insert. The [hosted infrastructure workflow](https://github.com/KrishnaDs007/flowengine-studio/actions/runs/51558288034) passed the writer HTTP tests for metadata, scope and permission. Hosted Python checks also passed.

## Phase 2 · Transactional workspace audit logging

**Status** · Committed and pushed in b6b7f36 and d6b896e

Added a transaction path that commits a workspace mutation and its audit event together. The live transaction test passed. The first run exposed interference between two test files sharing PostgreSQL. Running the files sequentially fixed that interference while preserving concurrent requests inside the enrollment test. The [hosted rerun](https://github.com/KrishnaDs007/flowengine-studio/actions/runs/51590764964) passed every check.

## Phase 2 · Audited workspace membership routes

**Status** · Committed and pushed in 3f84b85

Added admin-only membership grant and revoke endpoints. The [hosted PostgreSQL test](https://github.com/KrishnaDs007/flowengine-studio/actions/runs/51720158802) covered grants, revocations, cross-tenant and role denial, duplicate grants, and rollback if either route cannot write its audit event.

## Phase 2 · Workspace audit history

**Status** · Committed and pushed in 01578d9

Added an admin-only audit history endpoint with tenant-scoped, newest-first cursor pagination. The [hosted PostgreSQL integration test](https://github.com/KrishnaDs007/flowengine-studio/actions/runs/51720639601) verified stable ordering when audit events share a timestamp and passed without skips.

## Phase 2 · Workspace membership listing

**Status** · Committed and pushed in c91807f and 3f0280c

Added an admin-only membership list using the same bounded cursor format as audit history. The workspace-scoped query orders memberships by creation time and user ID. Both lists now use PostgreSQL timestamp text to preserve microseconds in cursors and accept previously issued millisecond cursors. The [hosted PostgreSQL run](https://github.com/KrishnaDs007/flowengine-studio/actions/runs/51721679936) applied the roster index migration and passed both pagination checks, including one-microsecond cursor boundaries.

## Phase 2 · Current session endpoint

**Status** · Committed and pushed in a0cdb2d

Added an authenticated session status endpoint that returns only the current user ID with caching disabled. The [hosted infrastructure workflow](https://github.com/KrishnaDs007/flowengine-studio/actions/runs/51722376945) passed the session endpoint tests and live PostgreSQL checks with no skips.

## Phase 2 · Workspace discovery

**Status** · Committed and pushed in 7b8d84b

Added a paginated workspace list for the authenticated user's current memberships and an index for the lookup. The [hosted PostgreSQL workflow](https://github.com/KrishnaDs007/flowengine-studio/actions/runs/51722781620) applied the index migration and passed the discovery integration checks with zero skips.

## Phase 2 · Workspace details

**Status** · Committed and pushed in 66fd653

Added workspace details scoped to the authenticated user's current grant. The [hosted PostgreSQL test](https://github.com/KrishnaDs007/flowengine-studio/actions/runs/51723313694) passed the access, cross-tenant denial and revocation cases with no skips.

## Phase 2 · Organization discovery

**Status** · Committed and pushed in 19d16d0

Added a paginated organization list and lookup index. The [hosted PostgreSQL workflow](https://github.com/KrishnaDs007/flowengine-studio/actions/runs/51953482651) applied the migration and passed the live discovery checks with no skips.

## Phase 2 · Organization details

**Status** · Committed and pushed in bccb119

Added a details endpoint scoped to the authenticated user's current organization membership. It returns the same fields as discovery, including for members without workspace grants. The [hosted PostgreSQL test](https://github.com/KrishnaDs007/flowengine-studio/actions/runs/51953975114) passed access and revocation checks with no skips.

## Phase 2 · Organization-scoped workspace listing

**Status** · Committed and pushed in 9d79712

Added a paginated list of the caller's workspace grants within one organization. The [hosted PostgreSQL workflow](https://github.com/KrishnaDs007/flowengine-studio/actions/runs/51955333753) passed the scoped listing and revocation checks with no skips.

## Phase 2 · Audited workspace role changes

**Status** · Committed and pushed in 292a3d0

Added an admin-only role change endpoint for existing workspace members. The update and audit event share a transaction. The [hosted PostgreSQL workflow](https://github.com/KrishnaDs007/flowengine-studio/actions/runs/51956059959) passed the live role change and audit rollback checks with no skips.

## Phase 2 · Last workspace admin protection

**Status** · Committed and pushed in 975badb

Serialized membership API mutations per workspace and rechecked the actor's permission before writing. Removing or demoting the last admin returns 409. The [hosted PostgreSQL workflow](https://github.com/KrishnaDs007/flowengine-studio/actions/runs/51956438256) verified that concurrent demotions left one admin and recorded a single role-change event.

## Phase 2 · Effective workspace permissions

**Status** · Committed and pushed in 4ef279c

Added effective action names to workspace details using the API's existing role policy. The [hosted PostgreSQL workflow](https://github.com/KrishnaDs007/flowengine-studio/actions/runs/51956754924) verified permissions for admin, editor and operator and confirmed that a role change updates the response.

## Phase 2 · Audit history action filtering

**Status** · Committed and pushed in fb8495f

Added an exact action filter and a supporting pagination index. The [hosted PostgreSQL workflow](https://github.com/KrishnaDs007/flowengine-studio/actions/runs/51957079674) applied the index migration and passed filtered pagination and tenant isolation checks with zero skips.

## Phase 2 · Workspace audit event details

**Status** · Committed and pushed in 241d246

Added an admin-only lookup by audit event ID in the authorized organization and workspace. The [hosted PostgreSQL workflow](https://github.com/KrishnaDs007/flowengine-studio/actions/runs/51957389257) verified event lookup and rejection of a valid event ID from another workspace.

## Phase 2 · Audit role transitions

**Status** · Committed and pushed in 5761c6c

Added previous and new role fields to audit events and a PostgreSQL constraint for new writes. The [hosted PostgreSQL workflow](https://github.com/KrishnaDs007/flowengine-studio/actions/runs/51957746731) applied the migration and passed the role-transition tests with zero skips.

## Phase 2 · Audit actor filtering

**Status** · Committed and pushed in b981dda

Added an actor ID filter to workspace audit history. [Hosted PostgreSQL CI](https://github.com/KrishnaDs007/flowengine-studio/actions/runs/51958754419) applied the migrations and verified combined actor and action filtering, paginated results, empty matches, invalid actor IDs and tenant isolation with zero skips.

## Phase 2 · Audit request filtering

**Status** · Committed and pushed in bf069fb

Added filtering by request UUID so workspace administrators can find audit events associated with an API request. [Hosted PostgreSQL CI](https://github.com/KrishnaDs007/flowengine-studio/actions/runs/51959837397) applied the tenant-scoped index migration and passed the live request-ID filtering checks with zero skips.

## Phase 2 · Audit time filtering

**Status** · Committed and pushed in a758b2a

Added optional inclusive start and exclusive end timestamps to audit history. [Hosted PostgreSQL CI](https://github.com/KrishnaDs007/flowengine-studio/actions/runs/51972232890) passed the live time boundary and cursor pagination assertions with zero skips.

## Phase 2 · Audit target filtering

**Status** · Committed and pushed in af87355

Added an audit target UUID filter with a tenant-scoped index. [Hosted PostgreSQL CI](https://github.com/KrishnaDs007/flowengine-studio/actions/runs/51972815915) applied the index migration and passed live target filtering and cursor pagination with zero skips.

## Phase 2 · Audit target type filtering

**Status** · Committed and pushed in 2022b3e

Added filtering by audited target type. [Hosted PostgreSQL CI](https://github.com/KrishnaDs007/flowengine-studio/actions/runs/51973804393) passed the live target-type filtering and cursor pagination assertions with zero skips.

## Phase 2 · Audit access after membership changes

**Status** · Committed and pushed in 2647b23

Added audit access regression coverage after promotion, demotion, and revocation. [Hosted PostgreSQL CI](https://github.com/KrishnaDs007/flowengine-studio/actions/runs/51975147394) passed the live assertions with zero skips.

## Phase 2 · Audit isolation between workspaces

**Status** · Committed and pushed in 23d16d2

Added coverage for audit lists and detail lookups in two workspaces within the same organization. [Hosted PostgreSQL CI](https://github.com/KrishnaDs007/flowengine-studio/actions/runs/52052908975) applied the migrations and passed the isolation assertions with zero skips. [Hosted Python checks](https://github.com/KrishnaDs007/flowengine-studio/actions/runs/52052909003) passed for the same commit.

## Phase 2 · Handoff

**Status** · Merged in daeb17d

Recorded the delivered foundations in the [roadmap](ROADMAP.md#phase-2-handoff). [PR #20](https://github.com/KrishnaDs007/flowengine-studio/pull/20) merged the audit batch. [JavaScript](https://github.com/KrishnaDs007/flowengine-studio/actions/runs/52053793669), [Python](https://github.com/KrishnaDs007/flowengine-studio/actions/runs/52053793627), and [infrastructure](https://github.com/KrishnaDs007/flowengine-studio/actions/runs/52053793613) checks passed on the merge commit.

## Phase 3 · Tenant-scoped workflow draft persistence

**Status** · Committed and pushed in 8cc1077

Added workflow and draft tables with composite tenant references. [Hosted PostgreSQL CI](https://github.com/KrishnaDs007/flowengine-studio/actions/runs/52057402451) applied the migration and passed the tenancy suite.

## Phase 3 · Workflow draft create and read routes

**Status** · Committed and pushed in 2395b09

Added editor-only creation and retrieval of workflow drafts. [Hosted PostgreSQL CI](https://github.com/KrishnaDs007/flowengine-studio/actions/runs/52058968606) verified draft creation, reads, and workspace isolation with zero skips.

## Phase 3 · Revision-checked workflow draft saves

**Status** · Committed and pushed in 00961bf

Added editor-only draft saves that atomically compare the expected revision and replace the graph. [Hosted PostgreSQL CI](https://github.com/KrishnaDs007/flowengine-studio/actions/runs/52059686300) passed live competing-save and workspace-isolation assertions with zero skips.

## Phase 3 · Workflow draft graph diagnostics

**Status** · Committed and pushed in a7a2e52

Added advisory graph diagnostics. [Hosted PostgreSQL CI](https://github.com/KrishnaDs007/flowengine-studio/actions/runs/52060230763) passed the live test for saving and retrieving an incomplete draft with diagnostics.

## Phase 3 · Immutable workflow version persistence

**Status** · Committed and pushed in 6e65ea5

[Hosted PostgreSQL CI](https://github.com/KrishnaDs007/flowengine-studio/actions/runs/52061586026) applied the version migration and passed tenant isolation and immutability assertions.

## Phase 3 · Workflow publishing

**Status** · Committed and pushed in 87aa072

Added operator-only publishing with atomic version and audit persistence. The dependency fixes followed in 4be3547. [Hosted infrastructure CI](https://github.com/KrishnaDs007/flowengine-studio/actions/runs/52063160531) passed the publish and rollback assertions and the Redis smoke job.

## Phase 3 · Trigger and node-contract validation

**Status** · Committed and pushed in 903ce5e

[Hosted PostgreSQL CI](https://github.com/KrishnaDs007/flowengine-studio/actions/runs/52063576840) passed live publish validation, including rejection of an unsupported node-contract version.

## Phase 3 · Typed ports and graph reachability

**Status** · Committed and pushed in e3d4e38

[Hosted PostgreSQL CI](https://github.com/KrishnaDs007/flowengine-studio/actions/runs/52064093936) passed live publishing assertions for compatible ports, type mismatches, and disconnected nodes.

## Phase 3 · Workflow graph limits

**Status** · Committed and pushed in d218d7b

Added graph limits for saves and publication. [Hosted PostgreSQL CI](https://github.com/KrishnaDs007/flowengine-studio/actions/runs/52511654154) passed the live limit assertions.

## Phase 3 · Workspace workflow listing

**Status** · Committed and pushed in ad26305

[Hosted PostgreSQL CI](https://github.com/KrishnaDs007/flowengine-studio/actions/runs/52512618665) applied the pagination index and passed workflow listing and workspace isolation tests.

## Phase 3 · Published workflow version details

**Status** · Committed and pushed in f666a1f

[Hosted PostgreSQL CI](https://github.com/KrishnaDs007/flowengine-studio/actions/runs/52513416391) passed live version lookup and isolation assertions with zero skips.

## Phase 3 · Published workflow version history

**Status** · Committed and pushed in f0148ea

[Hosted PostgreSQL CI](https://github.com/KrishnaDs007/flowengine-studio/actions/runs/52514045097) passed live version pagination and workspace isolation tests.

## Phase 3 · Draft publishability checks

**Status** · Committed and pushed in 6401b21

[Hosted PostgreSQL CI](https://github.com/KrishnaDs007/flowengine-studio/actions/runs/52516609026) passed the live draft validation and workspace isolation tests.

## Phase 3 · Draft-test snapshot persistence

**Status** · Committed and pushed in 3028358

[Hosted PostgreSQL CI](https://github.com/KrishnaDs007/flowengine-studio/actions/runs/52517495011) applied the snapshot migration and passed tenant isolation and immutability assertions.

## Phase 3 · Draft-test admission preparation

**Status** · Committed and pushed in bd84a19

[Hosted PostgreSQL CI](https://github.com/KrishnaDs007/flowengine-studio/actions/runs/52518342458) passed live snapshot capture, rollback, and workspace isolation tests.

## Phase 3 · Draft-test run persistence

**Status** · Committed and pushed in 9a600f7

[Hosted PostgreSQL CI](https://github.com/KrishnaDs007/flowengine-studio/actions/runs/52519031769) applied the run migration and passed tenant isolation and run-and-snapshot rollback tests.

## Phase 3 · Draft-test admission idempotency

**Status** · Committed and pushed in 44f6272

[Hosted PostgreSQL CI](https://github.com/KrishnaDs007/flowengine-studio/actions/runs/52519710645) applied the idempotency migration and passed concurrent retries and revision conflicts.

## Phase 3 · Draft-test admission API

**Status** · Committed and pushed in 0562cc0

[Hosted PostgreSQL CI](https://github.com/KrishnaDs007/flowengine-studio/actions/runs/52520640363) passed live HTTP admission, retries, and workspace isolation.

## Phase 3 · Draft-test run status

**Status** · Committed and pushed in 8ccf8f3

[Hosted PostgreSQL CI](https://github.com/KrishnaDs007/flowengine-studio/actions/runs/52521775748) passed live status, requester isolation, and access revocation.

## Draft-test execution status transitions

**Status** · Committed and pushed in a4f83a0

[Hosted PostgreSQL CI](https://github.com/KrishnaDs007/flowengine-studio/actions/runs/52755278586) applied the lifecycle migration and passed competing starts, terminal-state, and workspace isolation tests.

## Draft-test dispatch outbox

**Status** · Committed and pushed in db19b5f

[Hosted PostgreSQL CI](https://github.com/KrishnaDs007/flowengine-studio/actions/runs/52755972590) applied the outbox migration and passed live rollback and retry assertions.

## Draft-test Redis relay

**Status** · Committed and pushed in 7340208

[Hosted infrastructure CI](https://github.com/KrishnaDs007/flowengine-studio/actions/runs/52794383872) applied the lease migration and passed live PostgreSQL and Redis retry and deduplication tests.

## Draft-test worker consumption

**Status** · Committed and pushed in 5444957

[Hosted infrastructure CI](https://github.com/KrishnaDs007/flowengine-studio/actions/runs/52799182668) passed live successful runs, duplicate delivery, and invalid-snapshot tests.

## Draft-test Redis job recovery

**Status** · Committed and pushed in 6de3141

[Hosted infrastructure CI](https://github.com/KrishnaDs007/flowengine-studio/actions/runs/52912123263) applied the recovery migration and passed lost-job recovery, deduplication, and terminal-run exclusion.

## Durable draft-test steps

**Status** · Ready for review

Added completed step records that commit with a successful draft-test run. Attempts and output persistence are planned. Hosted verification is pending.

## Draft-test step history

**Status** · Ready for review

Added an ordered read-only view of completed steps for the requesting editor. Hosted verification is pending.
