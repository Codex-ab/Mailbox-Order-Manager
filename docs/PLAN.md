# Mailbox Order Manager — Phase 1 Implementation Plan

## 1. Recorded User Decisions

1. **PostgreSQL Environment:** Use **Supabase PostgreSQL** (via Session Pooler on port 5432) for development and integration testing because the current laptop has limited memory and no Docker runtime. Still provide `docker-compose.yml` (`postgres:16-alpine`) so reviewers can run the full stack locally with Docker.
2. **Execution Cadence:** Stop after each phase (Phase 2: Foundation + Auth + Domain + Order Creation/Retry -> Phase 3: Providers + Worker -> Phase 4: Customer & Admin UI -> Phase 5: Audit & Docs) for review and verification.
3. **Failure & Retry Policy:** Mock providers simulate ~20% failure **per mailbox provisioning call**. An order transitions to `FAILED` if any requested mailbox fails to provision. Admin retry (`FAILED -> PENDING`) re-provisions **only** mailboxes that are not already `ACTIVE`.

---

## 2. Repository Assessment

- Initial repository contained `README.md`, `AGENTS.md`, and a single initial commit on `main`.
- Runtime verified: Node `v26.10.0`, npm `12.2.0`, Windows PowerShell 5.1, no Docker installed, nothing listening on port 5432.

---

## 3. Architecture & Design Patterns

Strict layered architecture (`domain` <- `application` <- `infrastructure` <- `app/api` & UI):

| Layer | Responsibility | Location | Allowed Dependencies |
|---|---|---|---|
| **Presentation** | Next.js App Router pages & client forms | `src/app/` | API routes / auth guards |
| **API / Controller** | Auth guard, Zod validation, HTTP error mapping | `src/app/api/`, `src/lib/http/`, `src/lib/validation/` | Application services, auth helpers |
| **Application** | Use-case orchestration, authorization checks | `src/application/` | Domain layer, application port interfaces |
| **Domain** | State machine, rules, domain errors, types | `src/domain/` | Standard TypeScript only (zero Prisma/Next imports) |
| **Infrastructure** | Prisma repositories, DB client, providers, worker, DI container | `src/infrastructure/` | Application ports, Domain, Prisma/pg |

### Design Patterns

| Pattern | Location | Why Chosen | Alternative Rejected |
|---|---|---|---|
| **State Machine** | `src/domain/order/order-state-machine.ts` | Centralizes allowed `(from, to, actorType)` transitions and rejects invalid transitions deterministically | Ad-hoc `if` checks scattered in services/routes (risks inconsistent transitions) |
| **Repository** | `src/application/ports/` & `src/infrastructure/repositories/` | Decouples business services from Prisma/PostgreSQL details | Direct Prisma queries inside services and route handlers |
| **Strategy** | `src/application/ports/mailbox-provider.ts` & `src/infrastructure/providers/` | Uniform contract for Google and Microsoft mock providers with injectable randomness/failure strategy | `switch (provider)` inside worker business logic |
| **Dependency Injection** | `src/application/orders/*.service.ts` & `src/infrastructure/container.ts` | Services accept port interfaces via constructor for isolated unit/integration testing | Module-level singleton imports hardcoded inside services |
| **Service Layer** | `src/application/orders/` | Keeps Next.js route handlers thin and framework-agnostic | Placing business rules inside Next.js Route Handlers or Server Actions |
| **Worker / Queue (DB-backed job claiming)** (Phase 3) | `src/infrastructure/worker/` | Safe concurrent claiming via PostgreSQL row locking without holding DB transactions open during slow provider calls | Polling `SELECT * WHERE status='PENDING'` without row locks |

---

## 4. Data Model (PostgreSQL + Prisma 7)

### Enums
- `Role`: `CUSTOMER | ADMIN`
- `Provider`: `GOOGLE | MICROSOFT`
- `OrderStatus`: `PENDING | PROVISIONING | ACTIVE | FAILED`
- `MailboxStatus`: `PENDING | ACTIVE | FAILED`
- `ActorType`: `CUSTOMER | ADMIN | WORKER | SYSTEM`

### Models & Constraints
- **User**: `id` (cuid), `email` (unique), `passwordHash`, `name`, `role`, `createdAt`.
- **Order**: `id` (cuid), `customerId` -> `User`, `domain`, `provider`, `mailboxCount` (DB `CHECK ("mailboxCount" BETWEEN 1 AND 50)`), `status` (default `PENDING`), `idempotencyKey`, `attempt` (default `0`), `lockedBy?`, `lockedUntil?`, `lastError?`, `createdAt`, `updatedAt`.
  - Unique: `@@unique([customerId, idempotencyKey])`
  - Indexes: `@@index([status, createdAt])`, `@@index([customerId, createdAt])`, `@@index([provider, status])`
- **Mailbox**: `id` (cuid), `orderId` -> `Order` (`onDelete: Cascade`), `index` (`0..n-1`), `status` (default `PENDING`), `externalId?`, `idempotencyKey` (`@unique`, `${orderId}:${index}`), `lastError?`, `createdAt`, `updatedAt`.
  - Unique: `@@unique([orderId, index])`
- **AuditLog** (append-only): `id` (cuid), `orderId` -> `Order` (`onDelete: Cascade`), `fromStatus?`, `toStatus`, `actorType`, `actorId`, `reason?`, `metadata` (`Json?`), `createdAt`.
  - Index: `@@index([orderId, createdAt])`
  - Append-only enforcement: DB trigger rejecting `UPDATE`/`DELETE` (plus repository exposes insert/read only).

---

## 5. Order State Machine

```text
(none)       ---> PENDING       [CUSTOMER: create order]
PENDING      ---> PROVISIONING  [WORKER: atomic claim]
PROVISIONING ---> ACTIVE        [WORKER: all mailboxes ACTIVE]
PROVISIONING ---> FAILED        [WORKER: >=1 mailbox FAILED | SYSTEM: stale lease reaped]
FAILED       ---> PENDING       [ADMIN: retry failed order]
```

Every status change calls `assertTransition(from, to, actorType)` and executes inside a DB transaction using a conditional compare-and-set update (`WHERE id = ? AND status = ?`) paired with an `AuditLog` insert. Zero rows updated raises `ConcurrentModificationError`.

---

## 6. Idempotency & Concurrency Strategies

### Order Creation Idempotency
1. Client sends `Idempotency-Key` header (8–128 chars, UUID generated per form render).
2. `CreateOrderService` attempts `createWithMailboxes` in a single DB transaction (inserting `Order`, `N` `Mailbox` rows `0..n-1`, and initial `AuditLog`).
3. No pre-check-then-insert race: the DB unique constraint `@@unique([customerId, idempotencyKey])` is authoritative.
4. On Prisma `P2002` (caught outside the aborted transaction and mapped to a domain signal in the repository), the service reads the existing order by `(customerId, idempotencyKey)`:
   - Matching `(domain, provider, mailboxCount)` -> returns `{ order, created: false }` (HTTP 200 with `Idempotent-Replayed: true`).
   - Differing payload -> throws `IdempotencyKeyReusedError` (HTTP 409).
5. Different customers using the same key create independent orders because uniqueness is scoped to `(customerId, idempotencyKey)`.

### Worker Concurrency & Crash Recovery (Phase 3)
1. **Claim (short tx):** `SELECT id FROM "Order" WHERE status = 'PENDING' ORDER BY "createdAt" ASC LIMIT 1 FOR UPDATE SKIP LOCKED`, then CAS `PENDING -> PROVISIONING`, increment `attempt`, set `lockedBy` and `lockedUntil = now + lease`, insert `AuditLog`, commit.
2. **Provision (no open DB tx):** Iterate only mailboxes where `status != 'ACTIVE'`, calling `provider.provisionMailbox({ domain, idempotencyKey: mailbox.idempotencyKey })`, and persist each mailbox result immediately.
3. **Finalize (short tx):** CAS `PROVISIONING -> ACTIVE` if all mailboxes are `ACTIVE`, else `PROVISIONING -> FAILED`; clear lock fields and write `AuditLog`.
4. **Lease Reaper:** Reclaims `PROVISIONING` orders whose `lockedUntil < now()` by transitioning `PROVISIONING -> FAILED` (`SYSTEM` actor) so an admin can safely retry.

---

## 7. Authentication & Authorization

- Custom JWT session cookie (`session`, `httpOnly`, `sameSite: lax`, `secure` in production) signed with `jose` (`HS256`, 8h expiry, `SESSION_SECRET`).
- Seeded accounts via `prisma/seed.ts`:
  - `customer@example.com` / `Customer123!` (`CUSTOMER`)
  - `customer2@example.com` / `Customer123!` (`CUSTOMER`)
  - `admin@example.com` / `Admin123!` (`ADMIN`)
- `src/proxy.ts` (Next.js 16 convention) performs optimistic route redirects for `/customer/*` and `/admin/*`.
- Authoritative authorization happens server-side in `src/lib/auth/guards.ts` and application services (`CUSTOMER` sees only own orders; cross-customer lookup returns `404 OrderNotFound`; `ADMIN` sees all orders and can retry `FAILED` orders).

---

## 8. API Contracts

| Method | Path | Role | Request | Response |
|---|---|---|---|---|
| `POST` | `/api/auth/login` | Public | `{ email, password }` | `200` `{ user }` + Set-Cookie |
| `POST` | `/api/auth/logout` | Public | — | `200` `{ ok: true }` + Clear Cookie |
| `POST` | `/api/orders` | `CUSTOMER` | Header `Idempotency-Key`, Body `{ domain, provider, mailboxCount }` | `201` `{ order }` or `200` `{ order }` (`Idempotent-Replayed: true`) |
| `GET` | `/api/orders` | `CUSTOMER` (own) / `ADMIN` (all) | Query `?status&provider&page&pageSize` | `200` `{ items, total, page, pageSize }` |
| `GET` | `/api/orders/:id` | Owner `CUSTOMER` or `ADMIN` | — | `200` `{ order }` (with mailboxes & auditLogs) |
| `POST` | `/api/orders/:id/retry` | `ADMIN` | Body `{ reason? }` | `200` `{ order }` |

Error format: `{ error: { code: string, message: string, details?: unknown } }`.

---

## 9. Testing Strategy

- **Unit tests (`tests/unit/order-state-machine.test.ts`):** Exhaustive matrix of all `4 x 4` status pairs across all actor types (`CUSTOMER`, `ADMIN`, `WORKER`, `SYSTEM`).
- **Integration tests (`tests/integration/`, real PostgreSQL test schema):**
  - `create-order.test.ts`: order + N mailboxes + audit row created, idempotent replay returns same ID, `Promise.all` of 5 concurrent identical requests produces 1 order, cross-customer same key produces 2 orders, payload mismatch throws `IdempotencyKeyReusedError`, invalid counts rejected by Zod and DB `CHECK`.
  - `retry-order.test.ts`: `FAILED -> PENDING` logs admin actor and reason, retrying `ACTIVE`/`PENDING` throws `InvalidTransitionError`, concurrent retries produce 1 success + 1 conflict and 1 audit row.
- **Phase 3 Worker tests:** Success path, ~20% failure path, duplicate execution, concurrent worker claims, retry skipping already `ACTIVE` mailboxes, crash recovery.

---

## 10. Four-Hour Execution Timeline

| Phase | Scope | Allocation |
|---|---|---|
| **Phase 1** | Planning, repo assessment, architecture & schema design | 25 min |
| **Phase 2** | Next.js setup, Prisma schema, seed, auth, state machine, order services, tests | 80 min (30 + 50) |
| **Phase 3** | Provider strategy (`GoogleMockProvider`, `MicrosoftMockProvider`), safe worker, tests | 55 min |
| **Phase 4** | Customer & Admin UI dashboards, filters, pagination, retry controls | 45 min |
| **Phase 5** | Verification, engineering audit, `ARCHITECTURE.md`, `README.md`, `CLAUDE.md`, final commits | 35 min |
| **Total** | | **240 min** |
