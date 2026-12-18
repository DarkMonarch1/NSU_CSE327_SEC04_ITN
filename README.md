# SmartAdvisor NSU

**North South University — CSE 327 (Section 04), Software Engineering**  
**Supervisor:** Intisar Tahmid Naheen [ITN]

SmartAdvisor NSU is a course advising and registration engine built for North South University. It combines an 18-program academic auto-detector, a dual-algorithm auto-advisor, a prerequisite DAG and rule engine, live PostgreSQL registration, room-aware seat expansion, and an ITN-approved full-seat request workflow across web and mobile clients.

## Live deployments

| Surface | URL | Notes |
| :--- | :--- | :--- |
| **Web portal (Vercel)** | [https://smartadvisornsu-itn.vercel.app](https://smartadvisornsu-itn.vercel.app) | Mobile-responsive Next.js 14 App Router portal for students, faculty, and administration (360px–430px phones through desktop) with an animated radial **Moon ↔ Sun** dark/light theme toggle |
| **API (Render)** | [https://nsu-smartadvisor-api.onrender.com](https://nsu-smartadvisor-api.onrender.com) | Express + TypeScript API with SSE live updates |
| **Database** | Supabase PostgreSQL (session pooler, SSL) | Term `271` (**Spring 2027**) catalog: **901 courses**, **4,270 sections**, plus **6 archived ITN reference sections** |
| **Email OTP / approvals** | Brevo HTTPS API | Restricted to `@northsouth.edu` addresses; full-seat requests route exclusively to `intisar.naheen@northsouth.edu` |

The current academic term is `271` (displayed as **Spring 2027**), configured as `CURRENT_TERM_CODE = '271'` in `services/api/src/container.ts`.

## Core features

- **18-program NSU auto-detection:** The last two digits of a 10-digit NSU student ID resolve the student's program, department tab, required credits, core prefixes, and prerequisite chains (`GET /api/nsu-programs`). Unknown IDs fall back to General Undergraduate (130 Cr).
- **Dual-algorithm auto-advisor:** `POST /api/student/auto-advise` returns two plans — `milestone-first` (prioritizes core courses from the detected program) and `minimize-gaps` (maximizes prerequisite gap closure) — ranked with student time/day/faculty preferences.
- **Prerequisite DAG & advising rules:** Pure domain engines validate prerequisites, credit limits, standing, timetable clashes, and archived-section restrictions before any seat write.
- **Live PostgreSQL registration:** `POST /api/registration` commits enrollment with all-or-nothing rollback and emits a receipt (`#RDS-TXN-...`). Seats are reflected live to every connected client through Server-Sent Events (`GET /api/events`).
- **Server-side catalog pagination and filters:** `GET /api/sections` defaults to 25 rows/page and uses course-code prefix department tabs (`CSE`, `EEE/ECE`, `BBA`, `MAT/PHY/CHE`, `ENG/GED`, `Archived ITN`). Archived ITN sections carry `isArchived` + `archivedNote` and are never registrable.
- **Brevo OTP auth & RBAC:** OTP login is restricted to exact `@northsouth.edu` addresses and delivered via Brevo HTTPS API (with console/mock fallbacks in dev/tests). Roles `student | faculty | admin` guard `/api/student/*`, `/api/faculty/*`, and `/api/admin/*`.
- **Full-seat request → ITN-only approval → auto-enrollment:**
  - Students request a seat on a full section with a short reason (`POST /api/student/seat-requests`).
  - Notifications, approval links, and the in-app pending queue go **exclusively** to `intisar.naheen@northsouth.edu` (**Intisar Tahmid Naheen [ITN]**). No other faculty address can receive a seat-request email.
  - ITN approves from the faculty queue (`POST /api/faculty/seat-requests/:id/decide`) or via the one-click email link (`GET /api/faculty/seat-requests/approve-link?token=...`). Approval expands capacity by 1 seat (within the room physical limit), auto-enrolls the student in PostgreSQL, emits `seat_request_resolved`, and sends a Brevo confirmation to the student's `@northsouth.edu` address.
  - Duplicate pending requests are idempotent; decisions are idempotent; rejected or failed enrollments never consume a seat.
- **Room-aware capacity expansion:** `POST /api/faculty/sections/:id/expand-capacity` accepts a numeric `newCapacity` or `seatsToAdd` bounded by the room's physical ceiling. Every section view exposes `maxRoomCapacity`: labs 35–40, standard rooms 45–55, large lecture halls/auditoriums (`AUD`, `SAC 201`, `SAC 301`, `NAC 514`, `NAC 614`, or initial capacity > 55) 70–120. Faculty web and mobile UIs replace hardcoded `+5` controls with a custom numeric target plus quick steps (`+1`, `+2`, `+5`, `+10`) bounded by the room max badge.
- **Mobile-responsive web UI & radial dark mode:**
  - All 13 web routes adapt from 360px phones to desktop: sidebars and faculty navigation collapse into slide-over drawers below `lg` with backdrop/route-change/Escape dismissal, data tables scroll horizontally, the 7-day timetable keeps its time-slot column sticky while scrolling, and modals size to `w-[95vw] max-h-[88vh]` with internal scrolling.
  - A persistent **Dark/Light Mode** toggle (Moon in light mode ↔ Sun in dark mode) sits in the global navbar, faculty header, and login page. It persists to `localStorage`, applies Tailwind's `dark` class across every surface, input, table, modal, and badge, and uses the View Transitions API to expand the new theme with a circular `clip-path: circle(0px at x y)` → `circle(maxRadius at x y)` reveal from the clicked button (with a smooth CSS fallback and reduced-motion support).
- **Live web + mobile clients:**
  - Web: Next.js 14 portal with student dashboard (seat radar, full-section **Request Seat (ITN Approval)** modal, staged plan, auto-advisor comparison), schedule, completed courses, faculty exceptions queue + live pending seat requests, faculty courses & capacity, standing bypass rules, and admin health/escalations.
  - Mobile: Expo Router React Native starter wired to the same API, including full-section seat requests in Catalog, room-aware capacity controls, the ITN seat-request queue in Faculty, and a matching persistent **Moon ↔ Sun** dark/light toggle (AsyncStorage-backed) in headers/settings for Expo `.ipa`/`.apk` builds.

## Architecture

Hexagonal (ports & adapters), strict TypeScript throughout:

```
services/api/src/
  domain/        pure rules: types, advising DAG, schedule, auto-advisor,
                 nsu-programs, room-capacity, seat-request invariants
  ports/         repository, notifier, event-bus, and clock interfaces
  adapters/      PostgreSQL, in-memory, OTP sender, event bus (in-memory / Redis)
  catalog/       RDS4 parser, normalizer, sync service + CLI
  modules/       use-case services: auth, catalog, registration,
                 seat-request, section-capacity
  container.ts   composition root (the only place ports bind to adapters)
  routes.ts      thin Express HTTP/SSE delivery + RBAC + error mapping
  app.ts         Express app factory

apps/web/        Next.js 14 App Router portal (Tailwind, Lucide)
apps/mobile/     Expo / React Native app
services/rds-worker/  BullMQ background worker
data/inbox/      RDS4 CSV exports (Term 271)
infrastructure/  docker-compose (Postgres 16, Redis 7, API)
docs/            roadmap, demo runbook, progress addendum
```

Dependency direction is strictly one-way: `domain` imports nothing; `modules` import domain + ports; adapters implement ports; `container.ts` wires them; `routes.ts` stays thin. The web app never imports server code and talks HTTP only through `apps/web/src/lib/api.ts`.

## Key API endpoints

| Method | Path | Auth | Purpose |
| :--- | :--- | :--- | :--- |
| `GET` | `/health` | — | Liveness probe |
| `POST` | `/api/auth/otp/request` | — | Request Brevo OTP for `@northsouth.edu` |
| `POST` | `/api/auth/otp/verify` | — | Verify OTP and issue session token |
| `GET` | `/api/auth/me` | Bearer | Current session/profile |
| `PUT` | `/api/auth/profile` | Bearer | Update 10-digit NSU student ID + name |
| `GET` | `/api/courses` | — | Courses with derived seat counts |
| `GET` | `/api/sections` | — | Paginated sections (`term`, `department`, `search`, `page`, `limit`, `includeArchived`) |
| `GET` | `/api/catalog-info` | — | Term metadata (`Spring 2027 (Term 271)`) |
| `GET` | `/api/nsu-programs` | — | 18-program registry by ID suffix |
| `GET/PUT` | `/api/student/completed-courses` | Student | Transcript + derived CGPA/credits |
| `POST` | `/api/student/auto-advise` | Student | Dual auto-advisor plans |
| `POST` | `/api/student/seat-requests` | Student | Request a seat in a full section |
| `GET` | `/api/student/seat-requests` | Student | List own seat requests |
| `POST` | `/api/registration` | Student | Register sections (atomic, receipt) |
| `GET` | `/api/faculty/my-sections` | Faculty | Assigned sections |
| `GET` | `/api/faculty/seat-requests` | ITN only | Pending/resolved seat-request queue |
| `POST` | `/api/faculty/seat-requests/:id/decide` | ITN only | Approve & auto-enroll or reject |
| `GET` | `/api/faculty/seat-requests/approve-link` | Token | One-click ITN email approval (HTML or JSON) |
| `POST` | `/api/faculty/sections/:id/expand-capacity` | Faculty | Room-aware capacity expansion |
| `GET` | `/api/events` | — | SSE stream (`seat-update`, `capacity-update`, `seat_request_created`, `seat_request_resolved`) |
| `GET` | `/api/admin/health` | Admin | DB/Redis health |

Seeded demo accounts (OTP dev flow):

- `admin.registrar@northsouth.edu` — admin
- `intisar.naheen@northsouth.edu` — faculty (ITN; seat-request approver and 6 archived reference sections)
- `faculty.ece@northsouth.edu` — faculty
- `nova.ahmed@northsouth.edu` — faculty (NvA; ECE Department)
- `jihanur.ratul.241@northsouth.edu` — student (ID `2412159042`)

## Mobile builds

Two GitHub Actions workflows build installable artifacts:

- **Android APK** — `.github/workflows/build-android-apk.yml` (`Build Android APK`) runs on `ubuntu-latest` with Node 20 and Java 17 (Temurin), runs `npm ci`, `npx expo prebuild --platform android --clean`, `./gradlew assembleRelease`, and uploads `SmartAdvisor-android-apk` (`app-release.apk`).
- **Unsigned iOS IPA** — `.github/workflows/build-unsigned-ipa.yml` (`Build Unsigned iOS IPA`) builds an unsigned `.ipa` on a macOS runner using Expo prebuild + Xcode tooling, extracts any generated `*.app` bundle from the archive into `Payload/`, zips it, and uploads the IPA artifact.

Both mobile clients include the persistent Dark/Light theme toggle (stored via AsyncStorage) so dark mode works in compiled Expo `.apk` and `.ipa` builds.

The mobile app points at the live Render API by default via `EXPO_PUBLIC_API_URL` (`apps/mobile/.env.example`).

## Local development

```bash
# API
npm --prefix services/api run build
npm --prefix services/api test
npm --prefix services/api run dev        # http://localhost:4000

# Web
npm --prefix apps/web run lint
npm --prefix apps/web run build
npm --prefix apps/web run dev            # http://localhost:3000

# Mobile typecheck
cd apps/mobile && npx tsc --noEmit

# Catalog sync from data/inbox
npm --prefix services/api run sync -- --inbox ../../data/inbox --term 271 --db

# Database migration
npm --prefix services/api run db:migrate
```

`services/api/.env` configuration (never commit real secrets):

- `DATABASE_URL` — Supabase PostgreSQL connection string. If unset, the API falls back to in-memory seeded data / `data/inbox` RDS4 CSV.
- `BREVO_API_KEY`, `BREVO_SENDER_EMAIL`, `BREVO_SENDER_NAME` — Brevo HTTPS email for OTP and seat-request notifications. `OTP_SENDER=mock|console|brevo` can override auto-detection.
- `REDIS_URL` — enables `RedisEventBus`; otherwise `InMemoryEventBus`.
- `PORT` — defaults to `4000`.
- Web: `NEXT_PUBLIC_API_BASE_URL` overrides the API base; otherwise local dev uses `http://localhost:4000` and deployed builds use the Render API.

## Verification

All checks pass locally before merge:

- `npm --prefix services/api run build` — 0 TypeScript errors
- `npm --prefix services/api test` — 15 test files, 220 tests passing
- `npm --prefix apps/web run lint` — 0 warnings/errors
- `npm --prefix apps/web run build` — 13 routes built
- `cd apps/mobile && npx tsc --noEmit` — 0 errors

See `docs/BUILD_ROADMAP.md`, `docs/DEMO_RUNBOOK.md`, and `docs/PROGRESS_ADDENDUM.md` for implementation history and run instructions.
