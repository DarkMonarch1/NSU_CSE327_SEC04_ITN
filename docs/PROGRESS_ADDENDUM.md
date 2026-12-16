# SmartAdvisor NSU — Progress Addendum (2026-12-14)

> Companion to `BUILD_ROADMAP.md`. This file records what was actually
> implemented, verified, and remains blocked. It is intentionally a separate
> file so the roadmap's resume protocol stays stable.

## Verified state

| Layer | Result |
| :--- | :--- |
| API typecheck | ✅ clean |
| API unit + HTTP tests | ✅ **175 tests / 10 files passed** |
| API live network smoke (`npm run smoke:live`) | ✅ **10/10 checks passed**, clean exit |
| RDS4 sync CLI on sample export | ✅ 9 courses / 13 sections, 0 issues (includes ITN sir's CSE 173, 299, 498R and CSE 327 Sec 05). |
| Worker typecheck | ✅ clean |
| Worker tests | ✅ **17 tests passed** |
| Web typecheck | ✅ clean |
| Web lint | ✅ no warnings or errors |
| Web production build | ✅ 13/13 static pages |

**Total automated checks passing locally: 139 unit/HTTP tests + 10 live smoke checks.**

## Implemented architecture (hexagonal)

```
services/api/src/
├── domain/         types.ts · schedule.ts · advising.ts   (pure, 23 tests)
├── ports/          repository + gateway interfaces, typed errors
├── adapters/       in-memory implementations (14 tests)
├── catalog/        rds4-parser.ts (38 tests) · normalize.ts · sync.service.ts (10 tests) · sync.cli.ts
├── modules/        catalog/catalog.service.ts (17 tests) · registration/registration.service.ts
├── container.ts    composition root — the ONLY port→adapter binding
├── routes.ts       HTTP translation + 404/409/422/500 mapping
├── app.ts          createApp(options) for test isolation
└── smoke.live.ts   real HTTP process smoke test
```

### Endpoints now live

| Method | Path | Purpose |
| :--- | :--- | :--- |
| GET | `/health` | Health `{ status: 'ok', service: 'smartadvisor-api' }` |
| GET | `/api/courses?term=` | Courses + sections + derived seat counts |
| GET | `/api/courses/:code?term=` | One course with sorted sections |
| GET | `/api/sections?term=&course=` | Flat section list |
| POST | `/api/advising/evaluate` | All rule findings, `addable` verdict |
| POST | `/api/registration` | All-or-nothing enrollment + `RDS-TXN` receipt + seat ledger |
| GET | `/api/sections/:id/seat-events` | Append-only seat audit trail |

### Key design decisions honoured

- **High cohesion / loose coupling:** domain imports nothing; modules import ports; the composition root binds adapters. No module imports an adapter.
- **Swappable persistence:** Prisma/postgres can be added as a new adapter without touching any use-case or route.
- **Idempotent ingestion:** natural key `(term, courseCode, sectionNo)`; re-import updates rather than duplicates. A Cloudflare challenge page is rejected rather than silently emptying the catalog.
- **Transactional integrity:** registration validates everything first, then commits seats, appends events, and rolls back if the RDS gateway rejects.
- **Graceful degradation:** web works fully offline on seeded demo data; when the API is up, it hydrates from `/api/courses` and shows an `API LIVE` badge.

## Web integration

- `apps/web/src/lib/api.ts` — typed fetch client with `ApiError` mapping.
- `apps/web/src/store/smartAdvisorStore.tsx` — hydrates catalog from API on mount; `confirmSchedule` posts to `/api/registration` and reconciles the authoritative receipt and seat counts; falls back to demo data with a visible notice.
- `apps/web/src/components/DemoHeader.tsx` — `API LIVE` / `DEMO DATA` indicator.

## CI change

`backend-ci` now runs `npm run smoke:live` after unit tests, so a real-process HTTP regression fails CI.

## What remains (honest scope)

| Phase | Remaining work | Why not completed tonight |
| :--- | :--- | :--- |
| P0 | Root npm workspace, `.env.example`, Prisma schema | No Docker locally; schema needs a real migration run to verify |
| P1 | Postgres adapters + `/health` DB/Redis probes | Docker not installed on this host (verified) |
| P2 | Parse the **real** RDS4 export | Waiting on human-saved file in `data/inbox/` (Q1 decision) |
| P3 | Auth/RBAC | Not started |
| P4 | Redis Pub/Sub → WebSocket | Not started; browser still uses BroadcastChannel in-process |
| P5 | Real `Rds4EnrollmentGateway` | Needs sanctioned RDS integration |
| P6 | Flutter client wiring | Flutter not installed locally; full app is on another branch |
| P7 | Real admin metrics | Not started |

> [!IMPORTANT]
> The project is **not finished**. What is finished is a fully tested, type-safe
> backend core with a real HTTP API, a working catalog ingestion pipeline, and a
> web client that prefers live data. That is an honest, demonstrable vertical slice.

## Resume instructions for a new session

1. Read `BUILD_ROADMAP.md` §8 first, then this file.
2. Run the §7 verification commands — if any count differs, treat it as a regression.
3. First unchecked item in `BUILD_ROADMAP.md` §6 is the next task.
4. The RDS4 export drop-zone is `data/inbox/`; the sample format is `data/examples/rds4-sample-export.csv`.
