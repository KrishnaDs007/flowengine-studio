# Development setup and proposed versions

Phase 0 contains no installed project dependencies. Freeze exact patched versions and image tags during the Phase 1 dependency plan. Recommendations are stable release lines, not resolved lockfile pins.

| Phase | Recommended baseline |
| --- | --- |
| 1 | Node.js 24 LTS, at least 24.11; pnpm 10; Turborepo 2; strict TypeScript 5.9 for initial tooling; ESLint 9; Prettier 3; Vitest 4; Docker Compose v2; PostgreSQL 17; Redis 8 |
| 2–4 | NestJS 11 with Express 5 on the initial TypeScript 5.9 baseline, Prisma 7 with matching adapter/client and PostgreSQL driver, BullMQ 5, Supertest 7, Pino 10 and compatible OpenTelemetry packages |
| 6–9 | Next.js 16 active LTS and React/React DOM 19.2 with matching types, Tailwind CSS 4, shadcn/ui with current Radix components, React Flow 12, Zustand 5, TanStack Query 5, React Hook Form 7, Zod 4, Lucide React and Playwright 1.x. Add React Testing Library and Storybook when used. |

Node 24 satisfies Next.js 16 and Prisma 7 requirements. Prisma 7 uses a driver adapter and ESM integration. Prove the NodeNext output, Nest bootstrap and Prisma generation in a thin Phase 2 smoke check. NestJS 12 upgrades core tooling to ESM and schematics to TypeScript 6. Re-evaluate it before Phase 2 as a coordinated upgrade. Validate React peer ranges, Tailwind browser baselines, OpenAPI generation and Redis recovery when their packages enter the workspace.

References: [Node releases](https://nodejs.org/en/about/previous-releases), [pnpm installation](https://pnpm.io/installation), [Turbo support](https://turborepo.dev/docs/support-policy), [Next.js installation](https://nextjs.org/docs/app/getting-started/installation), [Next.js LTS policy](https://nextjs.org/support-policy), [Nest migration](https://docs.nestjs.com/migration-guide), [Prisma 7](https://www.prisma.io/docs/guides/upgrade-prisma-orm/v7), [PostgreSQL support](https://www.postgresql.org/support/versioning/), [BullMQ connections](https://docs.bullmq.io/guide/connections), [Redis licensing](https://redis.io/legal/licenses/), [Vitest guide](https://vitest.dev/guide/).

## Local PostgreSQL

From the repository root, copy .env.example to .env if you do not already have one. Set POSTGRES_PASSWORD to a local development password. PostgreSQL listens on 127.0.0.1:5432 by default. Set POSTGRES_PORT in .env if that port is in use.

```powershell
if (-not (Test-Path .env)) { Copy-Item .env.example .env }
# Set POSTGRES_PASSWORD in .env before starting Compose.
docker compose up -d --wait postgres
docker compose exec postgres psql -U flowengine -d flowengine -c 'SELECT 1;'
docker compose stop postgres
```

The postgres-data volume persists across restarts. The image uses POSTGRES_PASSWORD when it first initializes an empty volume. To change the password on an existing database, update the role in PostgreSQL and then update .env.

## Local Redis

Use the same root .env as PostgreSQL. Redis listens on 127.0.0.1:6379 by default. Set REDIS_PORT in .env to use a different host port.

```powershell
docker compose up -d --wait redis
docker compose exec redis redis-cli ping
docker compose stop redis
```

Expect PONG from redis-cli. The redis-data volume stores the append-only file across restarts. The noeviction policy keeps Redis from evicting queue data under memory pressure. This service is configured for local development.

## Prisma database workspace

Use the Node 24 release pinned in .node-version for Prisma. Run pnpm --filter @flowengine/database run db:validate to validate the PostgreSQL schema. To check connectivity, start the PostgreSQL service and set DATABASE_URL in the root .env. Use the local port and a URL-encoded password in postgresql://flowengine:<password>@127.0.0.1:5432/flowengine.

Run pnpm --filter @flowengine/database run db:check to execute SELECT 1. This is a read-only connectivity check. The [infrastructure workflow](../../.github/workflows/infrastructure.yml) starts PostgreSQL and Redis with Compose, runs the Prisma connectivity check and a BullMQ smoke job, then removes the CI containers and volumes.

## JavaScript workspace

From the repository root, run pnpm dev to start the Next.js web app on port 3000 and the NestJS API on port 4000 by default. Turbo watches the workspace and builds the API before starting it. The API respects API_PORT from the process environment or optional root .env file. Use Ctrl+C to stop the development tasks.

Run pnpm install --frozen-lockfile before starting on a fresh checkout. The workspace stores pnpm packages under the ignored .pnpm-store directory so different shells use the same store. Run pnpm check for formatting, lint, and TypeScript checks. Run pnpm test for TypeScript unit tests and pnpm build for production builds. Run `pnpm --filter @flowengine/api run test:integration` to build the API and test HTTP routing through Supertest.

The root scripts also accept npm run build and npm run dev after a pnpm install. Use the pinned Node version and run these commands from the repository root.

```powershell
pnpm install --frozen-lockfile
npm run build
npm run dev
```

The npm commands launch the scripts. pnpm installs and links the workspace packages. The root manifest also installs pnpm 11.25.0 locally so Turbo can start workspace tasks from npm scripts.

The [JavaScript checks workflow](../../.github/workflows/javascript.yml) runs the frozen install, formatting, lint, type checks, unit tests, NestJS integration tests, and Playwright smoke tests on Ubuntu for pull requests and pushes to main.

## Playwright smoke tests

Install Chromium's headless shell, then run the tests from the repository root.

```powershell
pnpm exec playwright install chromium --only-shell
pnpm run test:e2e
```

The command builds the workspace and starts the test servers on loopback ports 4300 and 4400. Playwright checks the homepage in Chromium and requests the API health endpoint. It stops both servers when the run finishes.

## FastAPI service

With the pinned Python and uv versions available, run from the repository root:

```powershell
Push-Location apps/ai-service
uv sync --locked
uv run --locked uvicorn main:app --host 127.0.0.1 --port 8000
```

From another terminal, request http://127.0.0.1:8000/health. HTTP 200 with a JSON status of ok confirms process liveness. Stop the server with Ctrl+C and run Pop-Location when finished.

Run the FastAPI tests from apps/ai-service with `uv run --locked python -m pytest`. The tests use an in-process client. The [Python checks workflow](../../.github/workflows/python.yml) runs the locked sync, Ruff lint and formatting, and pytest on Ubuntu.

## Execution worker

Start local Redis, then build and start the standalone worker from the repository root. The worker reads REDIS_URL from the environment or the optional root .env and defaults to redis://127.0.0.1:6379. Match the URL port to REDIS_PORT if you change the published Redis port.

```powershell
pnpm --filter '@flowengine/worker' run build
pnpm --filter '@flowengine/worker' run start
```

Wait for the worker to report that it is ready. In a second terminal, run the smoke producer.

```powershell
pnpm --filter '@flowengine/worker' run queue:smoke
```

The command enqueues a smoke job and waits for the worker to complete it. Stop the worker with Ctrl+C.
