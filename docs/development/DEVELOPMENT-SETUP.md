# Local development setup

## Prerequisites

- Node.js **24.22.3** and pnpm **11.25.0** for the web app, NestJS API, and execution worker. The repository pins these in [.node-version](../../.node-version) and [package.json](../../package.json).
- CPython **3.12.14** and uv **0.9.26** for [FastAPI](../../apps/ai-service/pyproject.toml).
- A running Docker engine with the Compose plugin for PostgreSQL and Redis.

Check your tools with `node --version`, `pnpm --version`, `uv --version`, and `docker compose version`. Run commands from the repository root unless a step changes directories.

## Install dependencies and start the web app and API

```sh
pnpm install --frozen-lockfile
pnpm dev
```

Open [the web app](http://localhost:3000) and [the API health endpoint](http://127.0.0.1:4000/health). The health endpoint returns `{"status":"ok"}`. Use Ctrl+C to stop both processes. The root `npm run build` and `npm run dev` commands also work after the pnpm install.

## Start PostgreSQL and Redis

Create a root `.env` from [.env.example](../../.env.example) if you do not have one. In PowerShell, run `Copy-Item .env.example .env`. On Linux, run `cp .env.example .env`. Set `POSTGRES_PASSWORD` to a local password. Set `DATABASE_URL` to `postgresql://flowengine:<encoded-password>@127.0.0.1:5432/flowengine`, using your URL-encoded password.

| Setting | Default or purpose |
| --- | --- |
| `API_PORT` | NestJS loopback port, default `4000` |
| `POSTGRES_PORT` | PostgreSQL host port, default `5432` |
| `POSTGRES_PASSWORD` | Password used when PostgreSQL initializes an empty volume |
| `DATABASE_URL` | PostgreSQL connection URL used by Prisma and the API's workspace grant lookup. The API opens connections on demand, and `/health` does not require a database. |
| `OIDC_ISSUER_URL`, `OIDC_CLIENT_ID`, `OIDC_CLIENT_SECRET`, `OIDC_REDIRECT_URI` | Required for OIDC login. Configure an HTTPS issuer and register the HTTPS application's exact `/api/v1/auth/callback` URL with the provider. The public origin must serve the API and the application root. |
| `WEB_ORIGIN` | Required for session-authenticated browser mutations. Set it to the public app origin, including the scheme and any non-default port, without a path or query. For OIDC deployments, use the HTTPS origin serving `OIDC_REDIRECT_URI`. |
| `REDIS_PORT` | Redis host port, default `6379` |
| `REDIS_URL` | Worker connection URL, default `redis://127.0.0.1:6379` |

If you change a host port, update the corresponding connection URL. The root `.env` is ignored by Git.

```sh
docker compose up -d --wait postgres redis
pnpm --filter '@flowengine/database' run db:validate
pnpm --filter '@flowengine/database' run db:check
docker compose exec redis redis-cli ping
```

With DATABASE_URL set to your local PostgreSQL instance, run `pnpm --filter @flowengine/database run db:migrate` to apply pending migrations. Infrastructure CI also deploys the migrations and checks identity constraints in a transaction that rolls back its test data.

The Prisma connectivity check runs `SELECT 1` and the Redis command returns `PONG`. Use `docker compose logs postgres redis` if startup fails. Use `docker compose stop postgres redis` to stop both services and preserve their data. Changing `POSTGRES_PASSWORD` in `.env` only affects initialization of a new volume. Change the database role password first when reusing an existing volume.

## Start FastAPI

In a separate terminal, run:

```sh
cd apps/ai-service
uv sync --locked
uv run --locked uvicorn main:app --host 127.0.0.1 --port 8000
```

Open [the FastAPI health endpoint](http://127.0.0.1:8000/health). It returns `{"status":"ok"}`.

## Check the execution worker

With Redis running, build and start the worker from the repository root:

```sh
pnpm --filter '@flowengine/worker' run build
pnpm --filter '@flowengine/worker' run start
```

After the worker reports that it is ready, run `pnpm --filter '@flowengine/worker' run queue:smoke` in a second terminal. It enqueues a BullMQ job and waits for completion. Use Ctrl+C to stop the worker.

With PostgreSQL and Redis running and migrations applied, run `pnpm --filter '@flowengine/worker' run queue:relay-draft-tests` to transfer up to 25 pending draft-test runs to the dedicated Redis queue and check up to 25 previously dispatched runs for missing Redis jobs. Repeat the command to drain additional batches, retry expired leases, or recover jobs after Redis data loss. Run `pnpm --filter '@flowengine/worker' run queue:consume-draft-tests` in a separate terminal to process those jobs. Use Ctrl+C to stop the consumer after its active jobs settle.

## Run local checks

```sh
pnpm check
pnpm test
pnpm --filter '@flowengine/api' run test:integration
pnpm exec playwright install chromium --only-shell
pnpm run test:e2e
```

The Playwright command builds the workspace and starts test servers on ports `4300` and `4400`. Use `pnpm build` for a standalone production build. On Linux, Playwright can install missing browser system libraries with `pnpm exec playwright install --with-deps --only-shell chromium`.

From `apps/ai-service`, run:

```sh
uv run --locked ruff check
uv run --locked ruff format --check
uv run --locked python -m pytest
```

See the workflows for [JavaScript checks](../../.github/workflows/javascript.yml), [Python checks](../../.github/workflows/python.yml), and [infrastructure integration](../../.github/workflows/infrastructure.yml).
