<div align="center">

<img src="apps/mobile/assets/icon.png" alt="SmartAdvisor NSU Logo" width="110" />

# SmartAdvisor NSU

**Autonomous, High-Concurrency Course Advising & Registration Platform for North South University**

<p>
  <a href="https://github.com/DarkMonarch1/NSU_CSE327_SEC04_ITN/actions/workflows/ci-cd.yml"><img src="https://img.shields.io/github/actions/workflow/status/DarkMonarch1/NSU_CSE327_SEC04_ITN/ci-cd.yml?branch=main&style=flat-square&logo=githubactions&logoColor=white&label=CI%2FCD%20Pipeline" alt="CI/CD Pipeline" /></a>
  <a href="https://github.com/DarkMonarch1/NSU_CSE327_SEC04_ITN/actions/workflows/build-unsigned-ipa.yml"><img src="https://img.shields.io/github/actions/workflow/status/DarkMonarch1/NSU_CSE327_SEC04_ITN/build-unsigned-ipa.yml?branch=main&style=flat-square&logo=apple&logoColor=white&label=iOS%20Unsigned%20IPA" alt="Build Unsigned iOS IPA" /></a>
  <img src="https://img.shields.io/badge/Tests-188%20Passing-6E9F18?style=flat-square&logo=vitest&logoColor=white" alt="188 Vitest Tests Passing" />
</p>

<p>
  <img src="https://img.shields.io/badge/Node.js-20%20LTS-339933?style=flat-square&logo=node.js&logoColor=white" alt="Node.js 20 LTS" />
  <img src="https://img.shields.io/badge/TypeScript-5.7-3178C6?style=flat-square&logo=typescript&logoColor=white" alt="TypeScript 5.7" />
  <img src="https://img.shields.io/badge/Next.js-14-000000?style=flat-square&logo=next.js&logoColor=white" alt="Next.js 14" />
  <img src="https://img.shields.io/badge/Expo%2052-React%20Native%200.76-000020?style=flat-square&logo=expo&logoColor=white" alt="Expo 52 React Native 0.76" />
  <img src="https://img.shields.io/badge/Express-4-404D59?style=flat-square&logo=express&logoColor=white" alt="Express 4" />
  <img src="https://img.shields.io/badge/PostgreSQL-16-4169E1?style=flat-square&logo=postgresql&logoColor=white" alt="PostgreSQL 16" />
  <img src="https://img.shields.io/badge/Redis-7-DC382D?style=flat-square&logo=redis&logoColor=white" alt="Redis 7" />
</p>

<p>
  <a href="#-overview--engineering-pillars">Overview</a> •
  <a href="#-system-architecture">Architecture</a> •
  <a href="#-platform-feature-matrix">Portals</a> •
  <a href="#-mobile-application-expo--react-native">Mobile</a> •
  <a href="#-authentication--demo-accounts">Auth & Demo</a> •
  <a href="#-api--worker-reference">API</a> •
  <a href="#-monorepo-structure">Structure</a> •
  <a href="#-local-quickstart">Quickstart</a> •
  <a href="#-cicd-pipelines">CI/CD</a> •
  <a href="#-team--branch-ownership">Team</a>
</p>

| Institution | Department | Course | Supervisor |
| :--- | :--- | :--- | :--- |
| **North South University (NSU)** | Department of Electrical & Computer Engineering (ECE) | **CSE 327 (Section 04)** — Software Engineering | **Intisar Tahmid Naheen [ITN]** |

</div>

---

## ✨ Overview & Engineering Pillars

**SmartAdvisor NSU** is an autonomous, high-concurrency course advising and registration platform built for **North South University**. It eliminates launch-minute seat contention, timetable clashes, prerequisite violations, and manual advisor approval bottlenecks across Web, Android, and iOS.

> [!NOTE]
> SmartAdvisor runs in a **dual-mode storage architecture**: PostgreSQL 16 + Redis 7 in production/Docker, and a zero-dependency in-memory adapter with identical concurrency and advising semantics for local development and headless Vitest CI runs.

### Core Engineering Pillars

- **Autonomous DAG Prerequisite & Senate Rule Engine** — Validates multi-tier prerequisite graphs in memory while enforcing NSU Academic Council policies before any seat is staged or locked.
- **Dual-Algorithm Auto-Advisor (`POST /api/student/auto-advise`)** — Generates ranked, clash-free schedules up to `18` credits using weighted scoring across prerequisite priority (`weightPrereq`), timetable gap minimization (`weightGaps`), and preferred days/time windows/faculty (`weightPreference`).
- **Zero Double-Booking via PostgreSQL 16 ACID Transactions** — Uses row-level pessimistic locking (`SELECT ... FOR UPDATE`) during registration to prevent race conditions and overbooking under concurrent load.
- **Sub-500ms Real-Time State Synchronization** — Streams live seat and roster mutations over Server-Sent Events (`GET /api/events`) backed by Redis 7 Pub/Sub (`smartadvisor-sync`) and browser `BroadcastChannel` tab federation.
- **Live NSU RDS4 Catalog Parser & BullMQ Worker** — Parses institutional RDS4 offerings via `npm run sync` (`services/api`) and processes background enrollment receipts with deterministic `SHA-256` verification signatures (`services/rds-worker`).

### NSU Academic Senate Rules & Policy Matrix

| Rule / Mechanism | Scope | Enforcement & Automated Behavior |
| :--- | :--- | :--- |
| **`RULE-4.2`** | Senior Standing Credit Floor | Requires `≥ 100` earned credits before allowing 400-level courses (e.g., `CSE 425`); routes blocked cases to advisor petition review. |
| **`RULE-2.1`** | Co-Registration Exemption | Permits concurrent enrollment in theory and prerequisite lab courses for eligible graduating seniors. |
| **`RULE-6.3`** | Consecutive Exam Load Rebalancer | Detects and flags 3 consecutive final examinations falling inside a 24-hour window. |
| **`RULE-8.4`** | Department Chair Seat Override | Authorizes controlled capacity expansion up to physical classroom fire-code safety limits. |
| **Program Registry** | `/api/nsu-programs` | Resolves degree program, department, and required credit ceiling automatically from a student's 10-digit NSU ID. |

---

## 🏛️ System Architecture

```mermaid
flowchart TD
    subgraph Clients["Client Applications"]
        Web["Next.js 14 Web Portal<br/>(apps/web :3000)<br/>Student • Faculty • Admin"]
        Mobile["Expo 52 / React Native App<br/>(apps/mobile)<br/>Android & iOS Companion"]
    end

    subgraph Core["Core API, Advising & Real-Time Sync"]
        API["Express 4 Clean-Architecture API<br/>(services/api :4000)<br/>Auth • Catalog • Advising • Registration"]
        SSE["SSE Event Stream<br/>(GET /api/events)"]
        PubSub["Redis 7 Pub/Sub<br/>(smartadvisor-sync)"]
        Parser["RDS4 Catalog Parser & Sync<br/>(npm run sync)"]
    end

    subgraph Persistence["Persistence & Async Queue"]
        Postgres[("PostgreSQL 16 ACID DB<br/>(smartadvisor-postgres :5432)<br/>SELECT ... FOR UPDATE")]
        RedisQueue[("Redis 7 Broker<br/>(smartadvisor-redis :6379)<br/>rds-enrollment-queue")]
        Worker["BullMQ RDS Worker<br/>(services/rds-worker)<br/>SHA-256 Receipts"]
    end

    Web -->|"REST API + Bearer Auth"| API
    Mobile -->|"REST API + Bearer Auth"| API
    API -->|"Live Mutations"| SSE
    SSE -->|"Sub-500ms Push"| Web
    SSE -->|"Sub-500ms Push"| Mobile

    API -->|"ACID Row-Locking"| Postgres
    API -->|"Publish Event"| PubSub
    PubSub -->|"Fan-out Sync"| API
    Parser -->|"Seed / Sync Offerings"| Postgres

    API -->|"Enqueue Enrollment Job"| RedisQueue
    RedisQueue -->|"Consume & Sign"| Worker
    Worker -->|"SHA-256 Receipt"| Postgres
```

### Technology Stack Overview

| Layer | Technologies | Key Responsibilities |
| :--- | :--- | :--- |
| **Web Frontend** | Next.js 14, React 18, TypeScript 5.7, Tailwind CSS 3.4, Lucide | Role-gated Student, Faculty, and Admin portals with `BroadcastChannel` + SSE sync |
| **Mobile Client** | Expo SDK 52, React Native 0.76.9, Expo Router 4, TanStack Query 5 | Cross-platform Android (Gradle 8.10.2) & iOS (unsigned IPA) companion app |
| **Backend API** | Node.js 20 LTS, Express 4, TypeScript 5.7, Vitest 2.1, Supertest | Clean ports/adapters architecture, OTP auth, DAG advising, Auto-Advisor, SSE hub |
| **Data & Queue** | PostgreSQL 16, Redis 7, BullMQ | Pessimistic row-locking (`SELECT ... FOR UPDATE`), Pub/Sub sync, SHA-256 receipts |
| **Infrastructure** | Docker Compose v2, GitHub Actions (`ubuntu-latest`, `macos-15-intel`) | Containerized Postgres/Redis/API stack, 4-job CI pipeline, automated iOS IPA builds |

---

## 🖥️ Platform Feature Matrix

### 🎓 Student Web Portal (`apps/web` — `/student/dashboard`, `/student/schedule`, `/student/completed-courses`)

The Student Web Portal delivers live Course Radar filtering, real-time timetable clash detection, completed-course transcript management, Dual-Algorithm Auto-Advising, and atomic registration locks.

| Route / View | User Action / Interaction | State Sync & Backend Integration | Validations & Edge Case Handling |
| :--- | :--- | :--- | :--- |
| `/student/dashboard`<br/>`/student/schedule` | **Section Staging (`+ Add to Cart`)** | Evaluates eligibility via `POST /api/advising/evaluate`; updates `stagedSectionIds` and broadcasts across SSE + `BroadcastChannel`. | Replaces existing section for the same course code; blocks duplicate staging; validates DAG prerequisites. |
| `/student/schedule` | **Section Drop (`Drop`)** | Removes the section from `stagedSectionIds`, recalculates total staged credits, and logs an audit entry. | Clears timetable slot cells immediately without modifying finalized enrollments. |
| `/student/schedule` | **Timetable Clash Matrix** | Evaluates day pairs (`ST`, `MW`, `RA`, `Thu`) and overlapping time intervals dynamically. | Prevents simultaneous time-slot bookings and highlights conflicting blocks visually. |
| `/student/dashboard` | **Rule 4.2 Standing Check** | Intercepts 400-level staging attempts when earned credits `< 100` and triggers the `rule_alert` modal. | Enforces Academic Senate standing policy and routes eligible students to advisor exception petitions. |
| `/student/dashboard` | **Seat Exhaustion Radar** | Detects `0` remaining seats on a target section and opens the `section_full` modal. | Lists open alternative sections for the same course code with 1-click switch support. |
| `/student/completed-courses` | **Transcript & GPA Manager** | Syncs passed courses via `GET/PUT /api/student/completed-courses` with live credit & CGPA recalculation. | Resolves degree requirements (`CSE`, `EEE`, `BBA`, etc.) from the student's 10-digit NSU ID. |
| `/student/schedule` | **Auto-Advisor & Atomic Lock** | Calls `POST /api/student/auto-advise` for ranked schedules and `POST /api/registration` to lock seats atomically. | Runs PostgreSQL `SELECT ... FOR UPDATE` row locks, issues a digital receipt, and updates seat counts live. |

---

### 👩‍🏫 Faculty Web Portal (`apps/web` — `/faculty/exceptions`, `/faculty/courses`, `/faculty/rules`)

The Faculty Portal equips department chairs and advisors with automated rule verification, 1-click petition resolution, live faculty section views, room capacity governance, and senate policy controls.

| Route / View | User Action / Interaction | State Sync & Backend Integration | Validations & Operational Policy |
| :--- | :--- | :--- | :--- |
| `/faculty/exceptions` | **6-Point Rule Checklist Audit** | Evaluates student standing, CGPA (`≥ 3.0`), prerequisite DAG, graduation horizon, and clearance status. | Highlights verified criteria and flags policy exceptions for advisor review. |
| `/faculty/exceptions` | **1-Click Exception Decision** (`Approve`, `Reject`, `Flag`) | Updates exception state (`approved`, `rejected`, `flagged`) and synchronizes across active portal tabs. | On `approve`: increments section capacity/enrolled counters; on `flag`: routes to SAC 502 advising queue. |
| `/faculty/courses` | **Faculty Roster & Capacity Control** | Fetches assigned offerings from `GET /api/faculty/my-sections` (`faculty` RBAC) and manages section capacity. | Enforces physical classroom fire-code safety caps (e.g., `LIB 602` max 55, `SAC 502` max 45). |
| `/faculty/rules` | **Senate Bypass Rule Toggles** | Toggles `RULE-4.2`, `RULE-2.1`, `RULE-6.3`, or `RULE-8.4` between Active and Suspended states. | Immediately updates advising validations and records executive actions in the audit log. |

---

### ⚙️ Admin Operations Portal (`apps/web` — `/admin/health`, `/admin/escalations`)

The Operations & Telemetry Portal provides live system observability, auto-scaling controls, SEV-1 bottleneck mitigation, and a classroom surge simulator.

| Route / View | User Action / Interaction | State Sync & Backend Integration | Telemetry & Operational Policy |
| :--- | :--- | :--- | :--- |
| `/admin/health` | **Live Telemetry & Catalog Health** | Polls `GET /api/admin/health` (`admin` RBAC) and tracks term code, catalog totals, p95 latency (`≤ 200 ms` SLA), and pool usage. | Flags SLA breaches in red (`> 200 ms`) and monitors PostgreSQL/Redis service readiness. |
| `/admin/health` | **Cluster Auto-Scaling (`Scale +2 Nodes`)** | Increments simulated `apiNodes` by `+2`, reduces p95 latency, and appends an `emerald` audit entry. | Demonstrates horizontal pod scaling behavior during peak registration traffic. |
| `/admin/health` | **Incident Acknowledgment** | Clears `surgeSpikeActive` alert flags and restores nominal operational banners. | De-escalates critical SEV-1 indicators once cluster mitigation is confirmed. |
| `/admin/escalations` | **SEV-1 Bottleneck & Emergency Section** | Tracks waitlisted student deficits (e.g., `CSE 327`) and provisions emergency sections (`+40` seats). | Marks escalations mitigated and broadcasts newly opened seats to student catalogs. |
| `DemoHeader` (Global) | **Surge Simulator & State Reset** | Triggers simulated high-concurrency load spikes (`3,450 req/s`) or restores pristine demo fixtures. | Supports live classroom demonstrations of failover, scaling, and recovery. |

---

## 📱 Mobile Application (Expo & React Native)

The cross-platform mobile companion (`apps/mobile`) is built with **Expo SDK 52**, **React Native 0.76.9**, **Expo Router 4**, **TanStack Query 5**, **Lucide React Native**, and **Expo SecureStore** for encrypted token persistence across Android and iOS.

| Route / Screen | Role Access | Capabilities & Live API Integration |
| :--- | :--- | :--- |
| `app/index.tsx` | All | Entry gate that verifies stored session tokens via `GET /api/auth/me` and redirects to `/login` or `/(tabs)/catalog`. |
| `app/login.tsx` | Public | Institutional `@northsouth.edu` OTP login + 1-tap Quick Sign-In cards for all 5 pre-registered NSU accounts. |
| `app/(tabs)/catalog.tsx` | Student | **Course Radar** with live search, department pills, remaining seat indicators, prerequisite checks, and section staging modals. |
| `app/(tabs)/schedule.tsx` | Student | Weekly NSU timetable grid, real-time clash detection, Dual-Algorithm Auto-Advisor modal, and 1-tap schedule registration lock. |
| `app/(tabs)/transcript.tsx` | Student | Completed courses ledger, earned credit & CGPA tracker, and automatic degree program badge resolution (`GET/PUT /api/student/completed-courses`). |
| `app/(tabs)/faculty.tsx` | Faculty | Faculty portal displaying instructor sections (`GET /api/faculty/my-sections`) and academic petition review tools. |
| `app/(tabs)/admin.tsx` | Admin | Registrar operations & system health monitor (`GET /api/admin/health`) with term/catalog telemetry. |

### Native Android & iOS Build Support

- **Android (`apps/mobile/android/`)**: Pre-configured native Gradle project (`Gradle 8.10.2`, `compileSdkVersion 35`, `minSdkVersion 24`, Hermes JS engine enabled) with adaptive launcher icons and splashscreen drawables (`npm run android`).
- **iOS (Unsigned IPA)**: Automated macOS Xcode build pipeline in [`.github/workflows/build-unsigned-ipa.yml`](.github/workflows/build-unsigned-ipa.yml) that verifies Metro bundling (`npx expo export --platform ios`), runs `expo prebuild --platform ios --clean`, archives without signing, and uploads `SmartAdvisor-unsigned.ipa`.

---

## 🔐 Authentication & Demo Accounts

SmartAdvisor enforces institutional `@northsouth.edu` email authentication across Web and Mobile clients:

1. **Institutional OTP Flow**: `POST /api/auth/otp/request` dispatches a 6-digit OTP; `POST /api/auth/otp/verify` validates the code and issues a Bearer session token.
2. **Automatic Role & Program Resolution**: Institutional emails map to `student`, `faculty`, or `admin` roles, and 10-digit NSU student IDs automatically resolve degree program rules (`CSE`, `EEE`, `BBA`, etc.).
3. **RBAC Protection**: `/api/faculty/*` requires `role === 'faculty'` and `/api/admin/*` requires `role === 'admin'`.

### Pre-Registered Quick Sign-In Accounts

| Account Name | Role | Institutional Email | Student ID | Bearer Session Token | Seeded Profile |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Jihanur Rahman Ratul** | `student` | `jihanur.ratul.241@northsouth.edu` | `2412159042` | `student-ratul-session` | CSE • 96/130 Cr • CGPA `3.64` |
| **Md Junayed Uddin** | `student` | `md.junayed.241@northsouth.edu` | `2412159142` | `student-junayed-session` | CSE • 96/130 Cr • CGPA `3.64` |
| **Intisar Tahmid Naheen [ITN]** | `faculty` | `intisar.naheen@northsouth.edu` | — | `itn-faculty-session` | Faculty Supervisor |
| **Dr. Nova Ahmed** | `faculty` | `nova.ahmed@northsouth.edu` | — | `faculty-ece-session` | ECE Faculty |
| **NSU Registrar Admin** | `admin` | `admin.registrar@northsouth.edu` | — | `admin-registrar-session` | IT Admin & Ops |

> [!TIP]
> All 5 accounts above are available as 1-click **Quick Sign-In** buttons on both the Web login screen (`apps/web/app/page.tsx`) and the Mobile login screen (`apps/mobile/app/login.tsx`).

---

## 🔌 API & Worker Reference

### Live REST & SSE Endpoints (`services/api :4000`)

#### Health & Metadata
| Method | Endpoint | Auth | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/` | Public | Service banner (`message`, `course`, `supervisor`). |
| `GET` | `/health` | Public | Health check returning `{ status: "ok", service: "smartadvisor-api" }`. |
| `GET` | `/api/catalog-info` | Public | Active catalog snapshot metadata and current term summary. |
| `GET` | `/api/nsu-programs` | Public | Full NSU degree program registry (`programs` + `fallback`). |

#### Authentication & Profile
| Method | Endpoint | Payload / Params | Description |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/auth/otp/request` | `{ "email": "...@northsouth.edu" }` | Issues a time-limited institutional OTP (`requestId`). |
| `POST` | `/api/auth/otp/verify` | `{ "email", "requestId", "code" }` | Verifies OTP and returns a signed Bearer `session`. |
| `GET` | `/api/auth/me` | `Authorization: Bearer <token>` | Validates the active Bearer token and returns `session`. |
| `PUT` | `/api/auth/profile` | `{ "studentId", "name" }` | Updates student display name and 10-digit NSU ID binding. |

#### Catalog & Sections
| Method | Endpoint | Query / Params | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/courses` | `?term`, `?page`, `?limit`, `?department`, `?search`, `?includeArchived` | Lists courses or returns paginated/filtered course sections. |
| `GET` | `/api/courses/:code` | `?term` | Returns detailed course metadata, prerequisites, and sections. |
| `GET` | `/api/sections` | `?page`, `?limit`, `?department`, `?search`, `?term`, `?course`, `?includeArchived` | Paginated section search across active and archived offerings. |
| `GET` | `/api/sections/:id/seat-events` | `:id` (section ID) | Returns immutable seat audit ledger entries for a section. |

#### Advising, Transcript & Registration
| Method | Endpoint | Auth / Payload | Description |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/advising/evaluate` | `{ "studentId", "sectionId", "planSectionIds": [...] }` | Evaluates prerequisites, clashes, credit limits, and seat availability. |
| `GET` | `/api/student/completed-courses` | Bearer Token | Returns completed courses, enriched credits, CGPA, and resolved degree program. |
| `PUT` | `/api/student/completed-courses` | `{ "completedCourses": [{ "code", "grade", "credits" }] }` | Persists transcript updates and recalculates earned credits and CGPA. |
| `POST` | `/api/student/auto-advise` | `{ "timeWindow", "preferredDays", "preferredFacultyInitials", "targetCredits", ... }` | Runs the Dual-Algorithm Auto-Advisor and returns ranked conflict-free `plans`. |
| `POST` | `/api/registration` | `{ "studentId", "termCode", "sectionIds": [...] }` | Atomically locks selected sections (`201 Created`) and issues a receipt. |

#### Real-Time Stream & RBAC Portals
| Method | Endpoint | Auth / RBAC | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/events` | Public | Server-Sent Events (SSE) stream broadcasting live `seat-update` events. |
| `GET` | `/api/faculty/my-sections` | Bearer (`faculty`) | Returns sections assigned to the authenticated faculty member (up to 50). |
| `GET` | `/api/admin/health` | Bearer (`admin`) | Returns system health, `termCode`, `catalogInfo`, and active services (`api`, `postgres`, `redis`). |

### BullMQ Background Worker (`services/rds-worker`)

Processes asynchronous enrollment jobs on queue **`rds-enrollment-queue`** and emits deterministic `SHA-256` verification receipts.

<details>
<summary><strong>View Sample Job Payload & SHA-256 Receipt Output</strong></summary>

**Job Payload:**
```json
{
  "studentId": "2412159042",
  "courseCode": "CSE 327",
  "section": 1,
  "semester": "Spring 2025"
}
```

**Job Result & Cryptographic Token:**
```json
{
  "success": true,
  "studentId": "2412159042",
  "courseCode": "CSE 327",
  "enrolledAt": "2026-11-18T07:19:34.000Z",
  "message": "Successfully processed enrollment for 2412159042 in CSE 327 Sec 1",
  "transactionId": "#RDS-TXN-A3B9F10C",
  "digitalSignature": "SHA256:e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855"
}
```

</details>

---

## 📂 Monorepo Structure

```text
NSU_CSE327_SEC04_ITN/
├── .github/
│   └── workflows/
│       ├── ci-cd.yml                  # 4-job parallel CI/CD pipeline (API/Worker, Web, Mobile, Docker)
│       └── build-unsigned-ipa.yml     # macOS Xcode pipeline for unsigned iOS .ipa artifacts
├── apps/
│   ├── web/                           # Next.js 14 App Router + TypeScript + Tailwind CSS portal
│   │   ├── app/                       # Routes: /student/*, /faculty/*, /admin/*, /login
│   │   └── src/
│   │       ├── components/            # Portal UI components & modal system
│   │       ├── store/                 # smartAdvisorStore.tsx (REST API + SSE + BroadcastChannel)
│   │       └── types/                 # Shared frontend TypeScript domain types
│   └── mobile/                        # Expo SDK 52 + React Native 0.76.9 (Android & iOS)
│       ├── app/
│       │   ├── (tabs)/                # catalog, schedule, transcript, faculty, admin tabs
│       │   ├── _layout.tsx            # Root Expo Router Stack + Providers + AuthProvider
│       │   ├── index.tsx              # Auth-aware entry redirect
│       │   └── login.tsx              # Institutional OTP & 5-account Quick Sign-In
│       ├── android/                   # Native Android Gradle 8.10.2 project & adaptive icons
│       ├── assets/                    # App icon, adaptive icon, splashscreen, favicon
│       ├── components/                # Providers.tsx & reusable UI primitives (UI.tsx)
│       ├── constants/                 # API endpoints & quick sign-in tokens
│       ├── hooks/                     # useAuth.tsx (SecureStore session & query cache)
│       ├── lib/                       # REST API client (api.ts)
│       └── types/                     # Mobile API DTO definitions
├── services/
│   ├── api/                           # Core Express 4 + TypeScript Clean-Architecture API (:4000)
│   │   ├── src/
│   │   │   ├── adapters/              # In-memory & PostgreSQL/Redis repository adapters
│   │   │   ├── catalog/               # RDS4 institutional catalog parser & sync service
│   │   │   ├── config/                # Runtime environment & validation config
│   │   │   ├── db/                    # PostgreSQL 16 schema migrations & connection pool
│   │   │   ├── domain/                # Advising rules, auto-advisor, schedule & NSU programs
│   │   │   ├── modules/               # Auth, catalog, advising, and registration use cases
│   │   │   ├── ports/                 # Clean-architecture repository & event bus interfaces
│   │   │   ├── seed/                  # Seeded courses, sections, and student fixtures
│   │   │   ├── routes.ts              # HTTP & SSE delivery layer
│   │   │   ├── container.ts           # Dependency injection & 5 seeded institutional accounts
│   │   │   └── app.ts                 # Express application entrypoint
│   │   ├── Dockerfile
│   │   └── package.json
│   └── rds-worker/                    # BullMQ + Redis background queue worker
│       ├── src/
│       │   ├── worker.ts              # SHA-256 receipt generation & queue processor
│       │   └── index.ts               # Worker runtime entrypoint
│       └── package.json
├── infrastructure/
│   └── docker-compose.yml             # PostgreSQL 16, Redis 7, and Core API orchestration
├── data/                              # Institutional catalog datasets
├── docs/                              # Architecture & engineering documentation
├── PROJECT_OVERVIEW.md                # System specification & roadmap
└── README.md                          # Monorepo documentation
```

---

## 🚀 Local Quickstart

### Prerequisites

- **Node.js 20.x LTS** & **npm 10+**
- **Docker Engine** & **Docker Compose v2+** (optional for local in-memory mode; required for PostgreSQL 16 + Redis 7)
- **Android Studio / JDK 17** (for `expo run:android`) or **Expo Go** on iOS/Android

### Step-by-Step Setup

#### 1. Infrastructure (`PostgreSQL 16` & `Redis 7`)
```bash
docker compose -f infrastructure/docker-compose.yml up -d
```
- **PostgreSQL 16**: `localhost:5432` (`user: smartadvisor`, `db: smartadvisor_db`)
- **Redis 7**: `localhost:6379`

#### 2. Backend Core API (`services/api`)
```bash
cd services/api
npm install
npm run typecheck
npm test
npm run smoke:live
npm run dev          # hot reload via tsx watch (or: npm run build && npm start)
```
- Optional database migration & live RDS4 catalog sync:
  ```bash
  npm run db:migrate
  npm run sync
  ```
- **API Endpoint**: `http://localhost:4000` • **Health Probe**: `http://localhost:4000/health`

#### 3. RDS Background Worker (`services/rds-worker`)
```bash
cd services/rds-worker
npm install
npm run typecheck
npm test
npm start
```

#### 4. Web Portal (`apps/web`)
```bash
cd apps/web
npm install
npm run lint
npm run build
npm run dev
```
- **Web Portal**: `http://localhost:3000`

#### 5. Mobile App (`apps/mobile`)
```bash
cd apps/mobile
npm install
npm run typecheck
npm run dev          # Start Expo dev server (scan QR with Expo Go)
npm run android      # Build & launch native Android app via Gradle
npm run ios          # Build & launch native iOS app (macOS/Xcode)
npm run web          # Launch Expo Web preview
```

### Key Environment Variables

| Variable | Service / App | Purpose |
| :--- | :--- | :--- |
| `PORT` | `services/api` | HTTP server port (defaults to `4000`) |
| `DATABASE_URL` | `services/api` | PostgreSQL 16 connection URI (falls back to in-memory store when omitted) |
| `REDIS_URL` | `services/api` | Redis 7 connection URI for Pub/Sub real-time event fan-out |
| `NEXT_PUBLIC_API_URL` | `apps/web` | Base URL of the Core API for Next.js client requests |
| `EXPO_PUBLIC_API_URL` | `apps/mobile` | Base URL of the Core API for Android/iOS/Web mobile clients |

---

## 🔄 CI/CD Pipelines

The repository enforces automated quality gates on pushes and pull requests to `main`:

1. **[`ci-cd.yml`](.github/workflows/ci-cd.yml)** — 4-job parallel pipeline on `ubuntu-latest`:
   - `backend-ci`: Typechecks, runs unit/integration tests, and executes `npm run smoke:live` for `services/api` and `services/rds-worker`.
   - `web-ci`: Runs ESLint and Next.js production build in `apps/web`.
   - `mobile-ci`: Runs TypeScript verification (`npx tsc --noEmit`) in `apps/mobile`.
   - `docker-smoke-test`: Validates `infrastructure/docker-compose.yml` and builds the API container image.
2. **[`build-unsigned-ipa.yml`](.github/workflows/build-unsigned-ipa.yml)** — macOS (`macos-15-intel`) Xcode pipeline:
   - Normalizes PNG assets, verifies iOS Metro bundling (`npx expo export --platform ios`), runs `expo prebuild --platform ios --clean`, builds an unsigned archive, and uploads `SmartAdvisor-unsigned.ipa`.

### Local CI Verification Commands

```bash
# 1. Backend CI (services/api & services/rds-worker)
(cd services/api && npm run typecheck && npm test && npm run smoke:live)
(cd services/rds-worker && npm run typecheck && npm test)

# 2. Web App CI (apps/web)
(cd apps/web && npm run lint && npm run build)

# 3. Mobile App CI (apps/mobile)
(cd apps/mobile && npx tsc --noEmit)

# 4. Docker Smoke Test (infrastructure)
docker compose -f infrastructure/docker-compose.yml config
docker build -t smartadvisor-api:smoke -f services/api/Dockerfile services/api
```

---

## 👥 Team & Branch Ownership

Every contributor develops on an assigned feature branch and opens pull requests targeting `main` after passing all CI/CD checks.

| Team Member | Role | Assigned Branch |
| :--- | :--- | :--- |
| **Jihanur Rahman** | Monorepo Core, CI/CD & Full-Stack | [`Jihanur-Rahman`](https://github.com/DarkMonarch1/NSU_CSE327_SEC04_ITN/tree/Jihanur-Rahman) |
| **MD. Sarafat Hossin Talukder Asif** | Web Platform (Next.js) & Mobile Platform (Expo / React Native) | [`MD.-Sarafat-Hossin-Talukder-Asif`](https://github.com/DarkMonarch1/NSU_CSE327_SEC04_ITN/tree/MD.-Sarafat-Hossin-Talukder-Asif) |
| **Md Junayed Uddin** | Backend, RDS Integration & Mobile App | [`Md-Junayed-Uddin`](https://github.com/DarkMonarch1/NSU_CSE327_SEC04_ITN/tree/Md-Junayed-Uddin) |
| **Sakib Uddin Mahamud** | Deployment & Cybersecurity | [`Sakib-Uddin-Mahamud`](https://github.com/DarkMonarch1/NSU_CSE327_SEC04_ITN/tree/Sakib-Uddin-Mahamud) |

---

<div align="center">

**SmartAdvisor NSU** • CSE 327 (Section 04) • Department of ECE • North South University

</div>
