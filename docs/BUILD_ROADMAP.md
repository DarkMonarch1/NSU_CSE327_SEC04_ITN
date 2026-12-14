# SmartAdvisor NSU — Build Roadmap & Engineering Handoff

> **Purpose of this document**
> This is the single source of truth for what exists, what is missing, and the exact order of work.
> It is written so that a **fresh agent session or a different account can resume without re-discovering the codebase**.
> Read §0 (Rules of Engagement) first, then §1 (Status), then §8 (Resume Protocol).
>
> **Course:** CSE 327 (Section 04) — Software Engineering
> **Supervisor:** Intisar Tahmeed Sir [ITN]
> **Repository:** `DarkMonarch1/NSU_CSE327_SEC04_ITN`
> **Last verified:** 2026-12-14 against branch `Jihanur-Rahman` @ `0e7e3ce`

---

## §0 — Rules of Engagement (read before writing any code)

These are standing constraints. They are **not** suggestions.

1. **Never modify `README.md`.** It is an 11-line original and must stay untouched. All documentation lives in `PROJECT_OVERVIEW.md` and `docs/`.
2. **Do not bypass access controls.** `https://rds4.northsouth.ac.bd` is protected by a Cloudflare managed challenge (verified: `HTTP/1.1 403 Forbidden` + `Cf-Mitigated: challenge`). Automated scraping, challenge solving, or credential spoofing is **out of scope**. See §5 for the sanctioned ingestion paths.
3. **Verify before claiming.** Flutter is **not installed on the local Windows host** (`flutter` is not on `PATH`). `flutter analyze` / `flutter test` can only be verified in GitHub Actions. Do not report a Flutter pass that was not observed.
4. **Keep CI green.** Every phase must leave `backend-ci`, `web-ci`, `mobile-ci`, and `docker-smoke-test` passing.
5. **Design constraints from the user:** high cohesion, loose coupling. Obey the dependency rules in §3.3. No cross-module imports that skip a layer.
6. **One feature at a time.** The user adds changes incrementally; land each as a reviewable commit, not a mega-diff.

---

## §1 — Verified Status Snapshot

### 1.1 Branch reality check (important)

| Branch | Web app | Mobile app | Backend |
| :--- | :--- | :--- | :--- |
| `Jihanur-Rahman` *(current)* | ✅ Full 4-portal demo (committed) | ⚠️ **Starter only** (113-line `main.dart`) | ⚠️ Stub (`/health`, `/`) |
| `MD.-Sarafat-Hossin-Talukder-Asif` | — | ✅ Full 17-file app (**unmerged**, +4,339 lines) | — |

> [!WARNING]
> The complete Flutter app is **only** on `MD.-Sarafat-Hossin-Talukder-Asif`. On `Jihanur-Rahman`, `apps/mobile/lib/main.dart` is still the generated starter screen. Mobile work on this branch either needs that branch merged first, or must be rebuilt here.

### 1.2 What genuinely works today

| Layer | File | State |
| :--- | :--- | :--- |
| API server | `services/api/src/app.ts` | 2 routes: `GET /health`, `GET /`. No DB, no auth, no domain. |
| API tests | `services/api/src/app.test.ts` | ✅ 2 Vitest tests, both pass locally. |
| RDS worker | `services/rds-worker/src/worker.ts` | BullMQ wiring real; `processRdsEnrollment` returns `success: true` **unconditionally** (pure mock). |
| Worker tests | `services/rds-worker/src/worker.test.ts` | ✅ 3 Vitest tests, all pass locally. |
| Web UI | `apps/web/app/**` | ✅ 8 real pages (~2,078 lines) + 5 components (~1,016 lines). Renders the full Figma design. |
| Web data | `apps/web/src/store/smartAdvisorStore.tsx` | ⚠️ 1,216-line client-only context store (`useState` + `localStorage` + `BroadcastChannel`). **Zero network calls.** |
| Mobile | `apps/mobile/lib/main.dart` | ⚠️ Starter on this branch. |
| Infra | `infrastructure/docker-compose.yml` | ✅ Postgres 16 + Redis 7 + API, health-checked. **Nothing connects to Postgres.** |

### 1.3 Confirmed gaps (grepped, not assumed)

- **No database layer anywhere.** `grep` for `pg|prisma|knex|drizzle|pool` across `services/**/*.ts` → **0 matches**.
- **No API client in the web app.** `grep` for `fetch(|localhost:4000|NEXT_PUBLIC_API` across `apps/web/**` → **0 matches**.
- **No authentication.** `apps/web/app/login/page.tsx` is a 1-line `export { default } from '../page'` re-export.
- **No root workspace.** No root `package.json`; each service installs independently (deps are duplicated three times).
- **`dist/` is untracked** ✅ (verified `git ls-files` → empty). It only exists locally from a build; `.gitignore` already covers it. No cleanup needed — dropped from P0.

---

## §2 — Gap Analysis → Work Needed

| # | Capability | Missing pieces | Phase |
| :-- | :--- | :--- | :--- |
| G1 | Persistence | Schema, migrations, repository layer, connection pooling | P1 |
| G2 | Real course catalog | RDS4 ingestion pipeline, provenance, idempotent upsert | P2 |
| G3 | API surface | REST endpoints for catalog, cart, advising, faculty, admin | P3 |
| G4 | Auth & RBAC | Session/token issue, role guard (student/faculty/admin) | P3 |
| G5 | Rule engine | Real prerequisite DAG, credit-standing, clash detection (currently UI-only logic) | P4 |
| G6 | Real-time sync | Redis Pub/Sub → WebSocket/SSE replacing `BroadcastChannel` | P4 |
| G7 | Worker execution | Replace mock `processRdsEnrollment` with an adapter-driven gateway | P5 |
| G8 | Web ↔ API wiring | Replace in-store state with API calls + optimistic updates | P6 |
| G9 | Mobile ↔ API wiring | Merge mobile branch, add HTTP client + models | P6 |
| G10 | Observability | Real metrics for the admin dashboard (currently `useState` values) | P7 |
| G11 | Repo hygiene | Root workspace, stop committing `dist/`, `.env.example` | P0 |

---

## §3 — Target Architecture

### 3.1 Shape: ports & adapters (hexagonal)

```
                         ┌─────────────────────────────┐
   apps/web  ───HTTP───► │  services/api (delivery)    │
   apps/mobile ─HTTP───► │  routers · ws · guards      │
                         └─────────────┬───────────────┘
                                       │ depends on interfaces only
                         ┌─────────────▼───────────────┐
                         │  modules/* (use-cases)      │
                         │  catalog · registration ·   │
                         │  advising · faculty · admin │
                         └──────┬──────────────┬───────┘
                                │              │
                   ┌────────────▼───┐   ┌──────▼─────────────┐
                   │ packages/domain│   │ ports (interfaces) │
                   │ pure TS rules  │   │ Repo · Cache ·     │
                   │ DAG · credits  │   │ RdsSource · Gateway│
                   └────────────────┘   └──────┬─────────────┘
                                               │ implemented by
                    ┌──────────────────────────▼───────────────────┐
                    │ adapters: Postgres* · Redis* · Rds4CatalogSource│
                    │           · Rds4EnrollmentGateway             │
                    └──────────────────────────────────────────────┘
```

**The rule:** arrow direction = dependency direction. `domain` imports nothing. `modules` import `domain` + ports. Adapters import ports. Delivery imports modules. **Nothing imports an adapter directly except the composition root.**

### 3.2 Proposed package layout

```
packages/
├── domain/            # Pure TS. Course, Section, Prerequisite graph, CreditLedger,
│                      # RuleEngine, ClashDetector. Zero I/O, 100% unit-testable.
├── contracts/         # Zod schemas + inferred DTO types + OpenAPI. Shared by api & web.
└── rds-client/        # RdsSource / EnrollmentGateway interfaces + implementations
                       # (ManualFileSource, HttpApiSource, MockSource).
services/
├── api/               # Delivery + composition root + modules.
├── rds-worker/        # BullMQ processors calling rds-client gateways.
└── catalog-sync/      # (NEW) scheduled ingestion: source → validate → upsert → audit.
apps/
├── web/               # Consumes contracts, talks only to services/api.
└── mobile/            # Consumes contracts, talks only to services/api.
```

### 3.3 Dependency rules (enforced by review + lint)

| From ↓ / May import → | domain | contracts | rds-client | api | web | mobile |
| :--- | :-: | :-: | :-: | :-: | :-: | :-: |
| `packages/domain` | — | ❌ | ❌ | ❌ | ❌ | ❌ |
| `packages/contracts` | ✅ | — | ❌ | ❌ | ❌ | ❌ |
| `packages/rds-client` | ✅ | ✅ | — | ❌ | ❌ | ❌ |
| `services/api` | ✅ | ✅ | ✅ | — | ❌ | ❌ |
| `apps/web` | ⚠️ types only | ✅ | ❌ | ❌ (HTTP only) | — | ❌ |
| `apps/mobile` | ⚠️ ports only | ✅ | ❌ | ❌ (HTTP only) | ❌ | — |

> Clients never import server code. They consume `contracts` for types and hit HTTP.

### 3.4 Cohesion rules per API module

Each module in `services/api/src/modules/<name>/` owns exactly:

```
<catalogue|registration|advising|faculty|admin|auth|sync>/
├── <name>.routes.ts        # HTTP surface only. No business logic.
├── <name>.service.ts       # Use-cases. Orchestrates domain + ports.
├── <name>.repository.ts    # Port interface + Postgres implementation.
├── <name>.schema.ts        # Zod request/response validation.
└── <name>.test.ts          # Unit tests against fakes.
```

If a use-case needs another module's data, it goes **through that module's service**, never by importing its repository.

---

## §4 — Data Model (PostgreSQL, Phase 1)

Proposed in `services/api/prisma/schema.prisma` (Prisma chosen for migration ergonomics; see §9 Q2).

```mermaid
erDiagram
    TERM ||--o{ SECTION : offers
    COURSE ||--o{ SECTION : "instantiated as"
    COURSE ||--o{ COURSE_PREREQUISITE : requires
    COURSE ||--o{ COURSE_PREREQUISITE : "is prerequisite for"
    INSTRUCTOR ||--o{ SECTION : teaches
    ROOM ||--o{ MEETING : hosts
    SECTION ||--o{ MEETING : "meets in"
    SECTION ||--o{ SEAT_EVENT : ledger
    STUDENT ||--o{ ENROLLMENT : registers
    SECTION ||--o{ ENROLLMENT : holds
    STUDENT ||--o{ EXCEPTION_CASE : raises
    SECTION ||--o{ WAITLIST_ENTRY : queues
    CATALOG_SYNC_RUN ||--o{ SYNC_SNAPSHOT : captures
```

### Core tables

| Table | Key columns | Notes |
| :--- | :--- | :--- |
| `terms` | `id`, `code` ("SPRING2025"), `phase`, `starts_at`, `ends_at` | Registration windows key off this. |
| `courses` | `id`, `code` ("CSE 327"), `title`, `credits`, `department`, `description`, `min_credits_required` | Catalog-level, term-independent. |
| `course_prerequisites` | `course_id`, `prereq_course_id`, `kind` (HARD/COREQ/CREDIT_FLOOR), `min_credits` | Powers the DAG. |
| `sections` | `id`, `course_id`, `term_id`, `section_no`, `capacity`, `enrolled`, `waitlist_cap`, `status` | `enrolled` is derived from `seat_events` but cached here for fast reads. |
| `meetings` | `id`, `section_id`, `day_pattern` ("ST"), `start_time`, `end_time`, `room_id` | One section → many meetings. |
| `instructors` / `rooms` | `id`, `name` / `id`, `building`, `code`, `physical_cap` | `physical_cap` enforces the lab-safety ceiling. |
| `students` | `id` (NSU ID), `name`, `program`, `credits_completed`, `cgpa`, `standing` | |
| `enrollments` | `id`, `student_id`, `section_id`, `status`, `rds_txn`, `created_at` | Unique `(student_id, section_id)`. |
| `seat_events` | `id`, `section_id`, `delta`, `reason`, `actor`, `created_at` | **Append-only seat ledger** — the source of truth for contention. |
| `exception_cases` | `id`, `student_id`, `section_id`, `category`, `status`, `statement`, `audit_json`, `decided_by` | |
| `bypass_rules` | `id`, `code` ("RULE-4.2"), `title`, `category`, `enabled`, `updated_at` | |
| `audit_logs` | `id`, `actor`, `action`, `target`, `details_json`, `created_at` | Every faculty/admin action lands here. |
| `catalog_sync_runs` | `id`, `source`, `started_at`, `finished_at`, `status`, `row_counts_json` | Provenance + auditability. |
| `sync_snapshots` | `id`, `run_id`, `payload_hash`, `raw_blob`, `fetched_at` | Lets us diff what changed between ingests. |

> [!IMPORTANT]
> **Seat integrity rule.** `sections.enrolled` is a *cache*. All mutations go through `seat_events` inside a transaction that does `SELECT ... FOR UPDATE` on the section row. This is what delivers the "zero double-booking" claim in `PROJECT_OVERVIEW.md`.

---

## §5 — RDS4 Course Ingestion (the blocked item)

### 5.1 What was verified

```
GET https://rds4.northsouth.ac.bd/offered_courses   → 403
GET https://rds4.northsouth.ac.bd/                  → 403
GET https://rds4.northsouth.ac.bd/login             → 403
GET https://rds4.northsouth.ac.bd/robots.txt        → 200

Response headers: HTTP/1.1 403 Forbidden · Cf-Mitigated: challenge · Server: cloudflare
```

`robots.txt` allows `User-agent: *` → `Allow: /` but sets `Content-Signal: ai-train=no` and explicitly disallows many automated agents. **Conclusion: there is no sanctioned path to scrape this page programmatically, and we will not attempt to defeat the challenge.**

### 5.2 Sanctioned ingestion options — **DECIDED: Option A**

| Option | How it works | Status |
| :--- | :--- | :--- |
| **A. Manual export → importer** | The project owner opens RDS4 in a normal browser, saves the offered-courses page (HTML) or copies the table to CSV, and commits it under `data/inbox/`. `catalog-sync` parses it offline. | ✅ **CHOSEN** (2026-12-14) |
| **B. Authenticated API replay** | Replay a captured XHR with a short-lived session token. | ❌ Rejected — couples us to an undocumented endpoint. |
| **C. Fixture-first** | Seed the 6 Figma-verified courses as fixtures. | ⏸️ Superseded by A; fixtures still ship as **test** data only. |

**Why A:** fully sanctioned (the human performs the access under their own account, in a normal browser), reproducible, auditable, and keeps zero credentials in the codebase. The importer is a pure offline parser, so it is trivially unit-testable.

> [!IMPORTANT]
> **Build gate.** Per the owner's instruction, no ingestion code is written until the export file is committed to `data/inbox/`. The real page shape is the contract the parser is written against — guessing it would produce a parser that silently mis-maps columns.

### 5.3 What to drop in `data/inbox/`

The owner provides one of these. Either is sufficient.

| Preferred | File | How to produce it |
| :--- | :--- | :--- |
| ✅ **HTML snapshot** | `data/inbox/rds4-offered-courses-<YYYY-MM-DD>.html` | Open `https://rds4.northsouth.ac.bd/offered_courses` while logged in → `Ctrl+S` → **Webpage, Complete** (or "HTML only"). Keep the original `<table>` markup intact. |
| ✅ **CSV export** | `data/inbox/rds4-offered-courses-<YYYY-MM-DD>.csv` | Copy the course table from the page, paste into a spreadsheet, export as CSV with a header row. |

Rules for the file:
- Include **every column visible on the page** even if we do not think we need it — unused columns are cheap, missing ones force a re-export.
- If the page paginates or filters by term, include the **term/semester label** somewhere (filename or a note in the commit message).
- Do not edit cell contents by hand; the parser will normalize.

When the file lands, P2 begins: inspect the real markup → write `Rds4HtmlParser` against it → snapshot-test the parse → wire the idempotent upsert.

### 5.3 Ingestion pipeline design

```
data/inbox/<file>  ──►  Parse  ──►  Normalize  ──►  Validate  ──►  Upsert  ──►  Audit
                          │           │             │             │            │
                    HTML/CSV     canonical     Zod schema    idempotent   sync_run +
                     parser      DTO shape     + DAG checks   by natural   snapshot
                                                              key
```

Idempotency: natural key is `(term_code, course_code, section_no)`. Re-running the same file must produce **zero** net changes. The parser is versioned; a `parser_version` is stored on `catalog_sync_runs`.

Normalized course DTO (this is the `contracts` shape — one shape for API, web, and mobile):

```ts
type CatalogCourse = {
  code: string;            // "CSE 327"
  title: string;           // "Software Engineering"
  credits: number;         // 3
  department: string;      // "ECE / CSE"
  minCreditsRequired?: number;  // 100 for CSE 425
  prerequisites: string[]; // ["CSE 215"]
  sections: {
    sectionNo: string;     // "01"
    instructor: string;
    dayPattern: string;    // "ST" | "MW" | "RA"
    startTime: string;     // "11:20"
    endTime: string;       // "12:50"
    room: string;          // "SAC 502"
    capacity: number;
    enrolled: number;
    waitlisted: number;
  }[];
};
```

---

## §6 — Phased Plan with Acceptance Criteria

Each phase is independently shippable and must leave CI green.

### P0 — Repo hygiene *(no product behaviour change)*
- [ ] Add root `package.json` with npm workspaces (`apps/*`, `services/*`, `packages/*`).
- [ ] Add `.env.example` per service (DB URL, Redis, port). Never commit `.env`.
- [ ] Update `PROJECT_OVERVIEW.md` structure block to include `packages/`, `docs/`, `data/` *(docs/ + data/ done)*.
- **Done when:** clean install from root works; all 4 CI jobs green.

### P1 — Persistence foundation
- [ ] `packages/domain` scaffold with `Course`, `Section`, `PrerequisiteGraph`, `CreditLedger` + unit tests.
- [ ] Prisma schema per §4; `prisma migrate dev` produces an initial migration.
- [ ] `PostgresCourseRepository` implementing `CourseRepository` port, with a fake for tests.
- [ ] `GET /health` extended to report DB + Redis reachability (still `200` with `status: ok` when healthy).
- **Done when:** migration applies to the compose Postgres; repository has passing tests against a fake; `/health` reflects DB state; existing 2 API tests still pass.

### P2 — Catalog ingestion *(gated on the RDS4 export landing in `data/inbox/`)*
- [ ] **Wait for** `data/inbox/rds4-offered-courses-<date>.{html,csv}` (see §5.3).
- [ ] Inspect the real markup and write `Rds4HtmlParser` (or `Rds4CsvParser`) against it — no guessed selectors.
- [ ] `packages/rds-client` with `CatalogSource` port + `FileSource` (implements the parser) and `FakeSource`.
- [ ] `services/catalog-sync` CLI: `npm run sync -- --file data/inbox/<file>`.
- [ ] Normalize + Zod validate + idempotent upsert + `catalog_sync_runs` audit row.
- [ ] Commit a trimmed real sample as a parser regression fixture (`data/fixtures/`).
- **Done when:** the real export parses into the DB; running sync twice yields identical row counts; a malformed file fails loudly with no partial writes; parser has a snapshot test against the captured sample.

### P3 — API surface + auth
- [ ] `modules/catalog` → `GET /api/courses`, `GET /api/courses/:code/sections`.
- [ ] `modules/auth` → `POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/auth/me`; role guard middleware.
- [ ] `modules/registration` → cart stage/unstage, `POST /api/registration/confirm` producing an `RDS-TXN` receipt.
- [ ] `packages/contracts` Zod schemas shared with `apps/web`.
- **Done when:** endpoints documented, RBAC enforced (a student cannot hit faculty routes), tests cover happy + forbidden paths.

### P4 — Domain rules + realtime
- [ ] Move prerequisite/credit/clash logic out of the UI into `packages/domain`; the API becomes authoritative.
- [ ] Redis Pub/Sub publisher; SSE or WebSocket endpoint streaming seat updates.
- **Done when:** a seat change made via API reaches a subscribed client; the rule engine has table-driven tests for full / few-seats / prereq-fail / credit-floor / clash.

### P5 — Worker execution
- [ ] `EnrollmentGateway` port; `Rds4EnrollmentGateway` (adapter) + `MockGateway`.
- [ ] `processRdsEnrollment` delegates to the gateway instead of returning `success: true`.
- **Done when:** worker tests cover success, retryable failure, and permanent failure; mock gateway remains the default in CI.

### P6 — Client wiring
- [ ] **Merge or rebase `MD.-Sarafat-Hossin-Talukder-Asif` first** so the real Flutter app exists on the working branch.
- [ ] `apps/web`: replace in-store mock data with API reads + optimistic writes; keep the store as a thin cache.
- [ ] `apps/mobile`: add `http` client + generated models from `contracts`; same endpoints as web.
- **Done when:** web and mobile both load the catalog from the API; cart actions persist across reloads.

### P7 — Observability
- [ ] Emit real request-rate, p95 latency, error-rate, and pool-utilisation metrics.
- [ ] `apps/web/app/admin/health` reads live values instead of fixed `useState`.
- **Done when:** auto-scaling a node visibly changes the reported p95, and values come from the API.

---

## §7 — Verification Matrix

| Check | Command | Where it runs |
| :--- | :--- | :--- |
| API typecheck + tests | `npm --prefix services/api run typecheck && npm --prefix services/api test` | Local ✅ / CI |
| Worker typecheck + tests | `npm --prefix services/rds-worker run typecheck && npm --prefix services/rds-worker test` | Local ✅ / CI |
| Web lint + build | `npm --prefix apps/web run lint && npm --prefix apps/web run build` | Local ✅ / CI |
| Mobile analyze | `flutter analyze --no-fatal-infos` | **CI only** (no local Flutter) |
| Mobile tests | `flutter test` | **CI only** (no local Flutter) |
| Compose validity | `docker compose -f infrastructure/docker-compose.yml config` | Local / CI |

> [!NOTE]
> On this Windows host, `npm` must be invoked as `cmd.exe /c npm ...` and run with `BypassSandbox: true`. Vitest fails under the sandbox with `EPERM: operation not permitted, realpath`.

---

## §8 — Resume Protocol (for a new session or a different account)

1. `git status` and `git log --oneline -5` — confirm branch and that the tree matches the last known state.
2. Re-read this file's §6. The first unchecked box is the current task.
3. Skim only the files that task names. Do **not** re-read the 1,216-line web store or all 8 pages — the gap table already tells you what matters.
4. Run the §7 verification commands for anything you touch.
5. Update §1.2, §1.3, and tick §6 boxes in the same commit as your code change.

**Known-good baseline to trust:** API 2/2 tests pass, worker 3/3 tests pass, `next build` compiles. If a new session sees anything different, treat it as a regression and investigate before proceeding.

---

## §9 — Decisions Log

| # | Question | **Decision** | Date |
| :-- | :--- | :--- | :--- |
| **Q1** | How do we get real RDS4 course data, given the Cloudflare challenge? | **Manual file importer (Option A).** Owner commits a browser-saved HTML or CSV export to `data/inbox/`; no ingestion code is written until that file exists. See §5.3. | 2026-12-14 |
| **Q2** | ORM / query layer | **Prisma**, but accessed **only** through repository ports. Every module defines its port interface; Prisma is an adapter. Swapping to Drizzle or raw `pg` later touches the adapter layer only. | 2026-12-14 |
| **Q3** | Mobile branch strategy | **Merge `MD.-Sarafat-Hossin-Talukder-Asif`** into the working branch before Phase 6 begins. | 2026-12-14 |
| **Q4** | Auth mechanism | **httpOnly session cookie** (not yet contested; safer default for a campus app). Revisit if the mobile client needs bearer-token parity. | Default |
| **Q5** | Realtime transport | **WebSocket** — matches the "WebSocket Seat Radar" copy already shipped in the UI. | Default |

### Q2 implementation note (swappability)

Because Prisma is confined to adapters, the domain must never see a Prisma type. Enforce with this boundary:

```
modules/<name>/<name>.repository.ts   ← declares `interface XRepository`  (port)
modules/<name>/<name>.prisma.ts       ← implements it using PrismaClient  (adapter)
```

The service constructor receives the **interface**. Tests pass a hand-written fake; production passes the Prisma adapter from the composition root. A lint rule (`no-restricted-imports` on `@prisma/client` outside `*.prisma.ts`) will keep it honest.

---

## §10 — Next Immediate Action

**Unblocked now:** P0 (repo hygiene) → P1 (persistence foundation, Prisma behind ports).

**Blocked:** P2 — waiting on the RDS4 export file in `data/inbox/` (per Q1).

**Note for P0:** since the mobile branch merges at P6 (Q3), do not restructure `apps/mobile` during P0/P1.
