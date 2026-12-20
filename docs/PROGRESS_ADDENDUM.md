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

## 2026-12-16 — Live student profile and academic stats

- `PUT /api/auth/profile` validates a 10-digit NSU student ID plus display name, re-keys the academic record (merging any transcript collected under a placeholder ID), stores the name in `academic_records.display_name`, and updates the active auth session.
- `academic_records.display_name` is added by an idempotent `ALTER TABLE ... IF NOT EXISTS`, so existing Supabase databases upgrade at boot.
- Next OTP login for a non-numeric email reuses the previously saved student ID, so profile setup happens once.
- `PUT /api/student/completed-courses` now derives earned credits and CGPA via `summarizeTranscript` (`domain/advising.ts`) instead of the old `cgpa = 0` placeholder. `F` earns no credit but counts as 0.0 quality points; `P` earns credit and is excluded from CGPA.
- The student store hydrates `GET /api/student/completed-courses` on load (and after every transcript save), then derives standing (`<30` Freshman, `30–59.5` Sophomore, `60–89.5` Junior, `>=90` Senior), CGPA, `earned / 130 Cr`, and the `NSU-<studentId>` cart token for the sidebar and dashboard clearance badge.
- `/login` blocks a student session whose ID is not 10 digits and shows a profile-setup form; a signed-in student can re-open the editor from the session card.

## 2026-12-16 — Automatic NSU program resolution

- `services/api/src/domain/nsu-programs.ts` maps the last two digits of a 10-digit NSU ID to 18 programs (`42` CSE, `43` EEE, `25` CEE, `10` Architecture, `30` BBA, `20` Economics, `46` Pharmacy, `47` BBT, `48` Microbiology, `26` ENV, `27` ETM, `18` Public Health, `15` English, `11` Law, `12` MCJ, `13` Anthropology, `14` Sociology, `16` History & Global Studies) with each degree's credit total and Course Radar tab. Unknown IDs fall back to General Undergraduate (130 Cr).
- `GET /api/nsu-programs` exposes that registry so the web login form can preview the program (`CSE • 130 Cr`) while the ID is typed; the API stays the single source of truth.
- Login (`verifyOtp`) and `PUT /api/auth/profile` persist `program_code`, `program_name`, `department` and `required_credits` in `academic_records` via an idempotent `ALTER TABLE ... IF NOT EXISTS`. `GET/PUT /api/student/completed-courses` and `PUT /api/auth/profile` return the resolved program.
- The sidebar and dashboard clearance card now show the program badge (`CSE • 130 Cr`) and use `required_credits` as the denominator (96/130, 96/120, 96/149, 96/170, …).
- Course Radar defaults to the detected program's department tab (CSE for `…42`, EEE/ECE for `…43`/`…10`/`…25`/`…27`, BBA for `…30`/`…20`, …) until the student clicks another tab; `All` and `Archived ITN` remain available.
- Registry prerequisite chains (CSE 115→215→225→373, EEE 141→211→241, MAT 116→120→130→250, ACT 201→202→FIN 254, ENG 102→103→111) are merged into every catalog/course read, so advising, registration evaluation and the auto-advisor all see the same chains.
- `milestone-first` ranks the detected program's core course codes ahead of higher-unlock electives from other departments; `minimize-gaps` is unchanged and `POST /api/student/auto-advise` keeps its response shape.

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

## 2026-12-18 — ITN seat-request workflow, room-aware capacity, mobile & deployment

- **Room-aware capacity:** `domain/room-capacity.ts` classifies labs (35–40), standard rooms (45–55), and large halls/auditoriums (`AUD`, `SAC 201`, `SAC 301`, `NAC 514`, `NAC 614`, initial capacity > 55 → 70–120). `SectionView.maxRoomCapacity` is exposed on every catalog/faculty/student section payload. `POST /api/faculty/sections/:id/expand-capacity` validates `newCapacity`/`seatsToAdd` against enrollment and room max, persists to PostgreSQL, and emits `capacity-update` over SSE.
- **Full-seat request → ITN-only approval → auto-enroll:** `seat_requests` table + repositories (in-memory and PostgreSQL), `SeatRequestService`, `section-capacity.service.ts`, Brevo/console/mock `SeatRequestNotifier`, and routes for students (`POST/GET /api/student/seat-requests`), ITN faculty (`GET /api/faculty/seat-requests`, `POST /api/faculty/seat-requests/:id/decide`), and one-click email approval (`GET /api/faculty/seat-requests/approve-link?token=...`). All notifications route exclusively to `intisar.naheen@northsouth.edu`; approval expands capacity by 1 within room max, auto-enrolls through `RegistrationService`, emits `seat_request_resolved`, and emails the student confirmation. Duplicate requests and decisions are idempotent.
- **SSE:** `/api/events` now forwards `capacity-update`, `seat_request_created`, and `seat_request_resolved` in addition to `seat-update`.
- **Web:** `apps/web/src/lib/api.ts` gained seat-request and capacity-expansion methods plus `maxRoomCapacity`. New live `SeatRequestQueue` component (ITN-only) appears on faculty exceptions and courses pages with an in-app header badge. Faculty course cards use a custom numeric target + quick steps (`+1`, `+2`, `+5`, `+10`) bounded by the room max. Student dashboard full-section rows now show **Request Seat (ITN Approval)** with a reason modal and live pending/approved/rejected status; SSE refreshes live.
- **Mobile:** `apps/mobile` gained `maxRoomCapacity`, seat-request APIs, ITN pending seat-request queue with Approve & Auto-Enroll / Reject on the Faculty tab, room-aware custom capacity expansion controls, and a full-section **Request Seat (ITN Approval)** reason modal in the Catalog tab.
- **CI / mobile builds:** added `.github/workflows/build-android-apk.yml` (`Build Android APK`, Node 20, Java 17 Temurin, Expo prebuild, Gradle `assembleRelease`, uploads `SmartAdvisor-android-apk`). Unsigned iOS IPA workflow remains in `.github/workflows/build-unsigned-ipa.yml`.
- **README** rewritten with live Render API, live Vercel portal, Supabase Term 271 catalog counts, Brevo OTP, 18-program auto-detection, dual-algorithm auto-advisor, room-aware capacity, ITN seat-request approval, and mobile APK/IPA workflows.
- **Verification:** API build clean; API tests **15 files / 220 tests passing**; web lint clean; web production build 13 routes; mobile `npx tsc --noEmit` clean; schema migration applied to Supabase PostgreSQL.

## 2026-12-20 — QA fix pass (Web, API, mobile)

- **Auto-advisor:** completed/enrolled courses excluded from both plans, theory+lab pairing enforced by section, strict prerequisite DAG gate, 400-level capstones/research gated behind `earnedCredits >= 90`, weightage sliders now affect candidate scoring, and target credit pills support 9/12/15/18. Day labels normalized to `Sun/Tue (ST)`, `Mon/Wed (MW)`, `Thu/Sat (RA)` with RA matching both Thu and Sat for theory/labs.
- **Auth & mobile advising:** `/api/auth/me` and `/api/auth/profile` always return `programCode`/`programName`; mobile schedule passes `programCode` to `POST /api/student/auto-advise`; mobile catalog/schedule expose Drop/Un-Enroll actions backed by `GET /api/student/enrollments`, `POST /api/registration/drop`, and `DELETE /api/registration/:sectionId`.
- **Web transcript:** `completed-courses` saves/reloads through `PUT /api/student/completed-courses`, moves Earned/Required + CGPA degree progress to the top, filters Trail/Electives to prerequisite-eligible courses by default with a Show All toggle, and imports NSU RDS3 grade-history PDFs via `POST /api/student/import-rds3-pdf` (`pdf-parse`, merge, persist, recalc credits/CGPA).
- **Web experience:** header Notification Bell drawer logs alerts and removed/un-staged course history (e.g. `CSE 327.04`) with 1-click Restore Course; floating toasts at `fixed bottom-5 right-5 z-50` auto-dismiss after 4s; SSE Live badge removed; `caret-transparent` utility added; 30-minute advising timer expiry persisted per user in localStorage; rotating motivational academic quote card added to Student Dashboard.
- **Navigation & faculty:** student/admin sidebars smooth-scroll deep links and keep hash highlights in sync; faculty ITN exception Enroll/Reject/Call for In-Person decisions persist status + audit log; duplicate FacultyHeader theme toggle removed.
- **Mobile UI:** regenerated `adaptive-icon.png` at 1024x1024 on `#0F172A` with the logo centered at 620px inside the safe zone; added slide-in navigation drawer across all tabs.
- **Verification:** API build clean; API tests **16 files / 242 tests passing**; web lint clean; web production build 14 routes; mobile `npx tsc --noEmit` reports only the two pre-existing missing `@expo-google-fonts/*` type errors in `app/_layout.tsx`.

## 2026-12-20 — Domain-locked SmartAdvisor AI Assistant (Web, API, mobile)

- **API:** added optional `GROQ_API_KEY` config (`config/env.ts`, `.env.example`), `AssistantService` (`modules/assistant/assistant.service.ts`), and `POST /api/assistant/ask` for any authenticated role. A deterministic pre-filter refuses off-topic requests before Groq; on-topic requests call Groq's OpenAI-compatible endpoint at `https://groq.com/openai/v1/chat/completions` (`llama-3.1-8b-instant`, `temperature: 0.2`, `max_tokens: 450`) with a strict system prompt grounded in SmartAdvisor feature knowledge, the authenticated user's live profile, and live Term 271 course/prerequisite matches. Missing keys, rate limits, and errors fall back to a deterministic knowledge + live catalog engine.
- **Web:** added floating `Ask SmartAdvisor AI` button at `fixed bottom-5 left-5 z-40` with a dark-mode-aware chat popover, four starter chips, and `api.askAssistant` through the single HTTP seam.
- **Mobile:** added a matching AI Guide button in the header/drawer opening the dark-mode-aware `AssistantModal` wired to `POST /api/assistant/ask`; added ambient `@expo-google-fonts/*` declarations so `tsc --noEmit` exits with 0 errors.
- **Verification:** API build clean; API tests **18 files / 258 tests passing**; web lint clean; web production build clean; mobile `tsc --noEmit` exits with 0 errors.
