# CLAUDE.md

Guidance and architecture rules for AI coding sessions on **Mailbox Order Manager**.

## Tech Stack
- **Framework:** Next.js 16 App Router, React 19, strict TypeScript (`strict: true`)
- **Database & ORM:** PostgreSQL + Prisma 7 (`prisma.config.ts`, `@prisma/adapter-pg`, generated client in `src/generated/prisma`)
- **Validation:** Zod (`src/lib/validation/`)
- **Authentication:** Custom HMAC-SHA256 JWT cookies via `jose` (`HS256`) + `bcryptjs`
- **Testing:** Vitest (`tests/unit/` and `tests/integration/`)

## Architecture & Layer Boundaries
Follow strict dependency direction (`Presentation/API -> Application -> Domain <- Infrastructure`):

1. **Domain (`src/domain/`)**
   - Pure TypeScript only. **MUST NOT** import Prisma, Next.js, or infrastructure modules.
   - Owns `OrderStateMachine`, domain types, and `DomainError` subclasses.
   - All order status changes must be validated through `assertTransition(from, to, actorType)`.

2. **Application (`src/application/`)**
   - Use-case services (`CreateOrderService`, `RetryOrderService`, `GetOrderService`, `ListOrdersService`, `LoginService`).
   - Constructor-injected ports (`src/application/ports/`). **MUST NOT** import `PrismaClient` directly.

3. **Infrastructure (`src/infrastructure/`)**
   - Prisma repositories (`prisma-order.repository.ts`, `prisma-user.repository.ts`), `prisma.ts` client factory, composition root (`container.ts`), provider adapters, and background worker (Phase 3).
   - Maps Prisma errors (e.g., `P2002`) into domain-level signals/errors before crossing into Application.

4. **API & Presentation (`src/app/`, `src/lib/`)**
   - Route handlers (`src/app/api/`) must remain thin: authenticate -> parse with Zod -> call service -> map errors with `toHttpResponse()`.
   - **NO** business logic or direct database queries inside Next.js route handlers or React components.
   - Next.js 16 conventions: `src/proxy.ts` handles optimistic route redirects; dynamic `params` in route handlers and `cookies()` are async (`await`).

## Key Commands
- `npm run dev` — Start Next.js dev server
- `npm run build` — Production build
- `npm run lint` — Run ESLint
- `npm run typecheck` — Run `tsc --noEmit`
- `npm run test` — Run all Vitest tests
- `npm run test:unit` — Run unit tests (`tests/unit/`)
- `npm run test:integration` — Run PostgreSQL integration tests (`tests/integration/`, uses `TEST_DATABASE_URL`)
- `npm run db:generate` — Generate Prisma client
- `npm run db:migrate` — Run `prisma migrate dev`
- `npm run db:deploy` — Run `prisma migrate deploy`
- `npm run db:seed` — Seed customer and admin accounts

## Engineering Restrictions
- Never implement idempotency only in application memory or frontend state; rely on PostgreSQL `@@unique([customerId, idempotencyKey])`.
- Never hold database transactions open across slow external provider calls.
- Never allow `AuditLog` updates or deletes; audit logs are strictly append-only.
- Never commit `.env` files or generated secrets.
- Always run `typecheck`, `lint`, and tests before committing, and never report unrun checks as passing.
