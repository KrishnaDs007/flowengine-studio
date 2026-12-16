# Technology stack and components

| Component | Technology and responsibility | Status |
| --- | --- | --- |
| Repository tooling | pnpm workspaces and Turborepo manage JavaScript packages and tasks. | Available |
| Web application | Next.js App Router, React, and strict TypeScript provide the browser entry point. | Static starter available |
| AI service | uv and CPython manage an independent Python project. FastAPI is the internal service for future specialized AI processing. | FastAPI starter with liveness endpoint available |
| Core API | NestJS owns business logic, authentication, authorization, tenant scope, workflow versions, credentials, REST, and SSE. | NestJS starter with liveness endpoint available |
| Execution worker | TypeScript handles durable workflow execution, retries, scheduling, and node handlers. | Runnable process and shutdown handling available |
| Persistence and dispatch | PostgreSQL and Prisma own durable data. Redis and BullMQ coordinate background delivery. | Compose services and Prisma schema available. Queue integration planned. |
| Product UI | Indus defines visual behavior. Tailwind, shadcn/ui, Radix, and React Flow support planned UI and editor work. | Design direction approved |

NestJS retains ownership of core application data and authentication. The Python service will own specialized processing and communicates through an internal interface. It has no direct ownership of core database tables. See [system overview](HLD.md), [module boundaries](LLD.md), and [recorded decisions](../adr/README.md).
