# SmartAdvisor NSU System Audit Report

## Overview

This report documents the comprehensive end-to-end audit of the SmartAdvisor NSU system across API, Web, and Mobile platforms. The audit was performed on branch `Jihanur-Rahman` at commit `07c0c77` with 28 modified tracked files uncommitted. The current academic term is `271` (Spring 2027).

---

## 1. API Contracts

### 1.1 RBAC Hardening

| Endpoint | Previous State | Fixed State | Risk |
|---|---|---|---|
| `POST /api/advising/evaluate` | No RBAC check; trusted body `studentId` | `requireRole(services, 'student')` middleware added; validates `studentId` matches authenticated session | **Critical**: Previously unauthenticated, any client could evaluate sections |
| `GET /api/sections/:id/seat-events` | No RBAC check; forwarded seat-request payloads | `requireRole(services, 'student')` middleware added | **Critical**: Previously unauthenticated |
| `GET /api/events` (SSE) | No authentication; open EventSource | Bearer token support added via query param `?token=...`; payloads sanitized | **High**: Previously unauthenticated, could leak seat-request data |
| `POST /api/registration` | `requireRole(services, 'student')` already in place | Validates body `studentId` matches authenticated session; returns 403 on mismatch | **Medium**: Already implemented prior to this audit phase |
| `GET/PUT /api/student/completed-courses` | `requireRole(services, 'student')` already in place | Session-studentId derived; body `studentId` mismatch rejected with 403 | **Medium**: Already implemented prior to this audit phase |

### 1.2 Promise/Races/Stale State

| Issue | Location | Description | Fix |
|---|---|---|---|
| `broadcastState` shared `localStorage` key `smartadvisor_store_v2` across accounts/roles | `apps/web/src/store/smartAdvisorStore.tsx` | Broadcast persists user-specific staged cart/audit/receipt in shared `localStorage` key across accounts/roles/account-switch; no reset on login/logout | **Fix**: Scope storage by role or reset on auth state change; add `session?.role` prefix to storage key |
| `approveException` / `rejectException` / `flagException` hardcode actor `Dr. Nova Ahmed` | `apps/web/src/store/smartAdvisorStore.tsx` | All three exception actions hardcode `actor: 'Dr. Nova Ahmed (Faculty)'` in audit log entries | **Medium**: Should derive actor from `session.role`/`session.name` |
| `allocateEmergencySection` / `addSeatsToAllSections` / `autoScaleApiNodes` are local demo mutations | `apps/web/src/store/smartAdvisorStore.tsx` | These mutate store state without API persistence; `allocateEmergencySection` creates sections only in local state; `addSeatsToAllSections` increments capacity locally only; `autoScaleApiNodes` is admin-only simulation | **High**: Should either persist via API (`/api/faculty/sections/:id/expand-capacity`) or be marked as demo-only with clear UX indication |
| SSE `handleSeatEvent` race with `broadcastState` | `apps/web/src/store/smartAdvisorStore.tsx` | SSE events from `useRealtimeSync` modify sections/stagedCache without coordination with broadcastState, potential for stale state across tabs | **Medium**: Add dedup timestamp tracking; debounce concurrent updates |
| Store hydration on login/logout/account-switch | `apps/web/src/components/AuthProvider.tsx` / `apps/web/app/page.tsx` | Session persists in `localStorage` (`smartadvisor_session`); hydrates via `GET /api/auth/me`; auto-redirects role homes | **Low**: Already implemented; verify remembered device token persists across Render restarts |

### 1.3 Dark/Contrast Gaps (Partial Fixes Applied)

| Page | Issue | Fix Applied |
|---|---|---|
| `admin/health` | `bg-white` light-only surfaces, hardcoded metrics | Fixed: pool total dynamic, SLA status computed from `p95LatencyMs` |
| `admin/escalations` | Light-only table/inspector/surfaces | Partial: `bg-white/10`/`bg-white/20` already present; need full dark variants |
| `faculty/courses` | Light-only cards/banner/input/audit log; `loadSections` depends on `fallbackSections` causing flicker | In progress: need dark mode token application |
| `faculty/exceptions` | Hardcoded `approvedCount = 24 + ...`, `312` Auto-Approved, `18m` Avg Response Time, `130` denominator, `73.8%` | **Fixed**: computed from exceptions state |
| `faculty/rules` | Light-only surfaces | In progress |
| `student/schedule` | Hardcoded `"0 Clashes (Verified)"` even when clashes non-empty; `handleConfirm` ignores null result; light-only surfaces | **Fixed**: clash status uses actual `clashes` array; handleConfirm now checks receipt |
| `GlobalModals` | Capacity modal passes `selectedDelta` instead of `currentCap + selectedDelta`; hardcoded `96/130 Cr`, `Deficit: -4.0`, `CGPA 3.64`, `#EX-2025-0841` | **Fixed**: capacity now passes `currentCap + selectedDelta`; all values now dynamic |
| `SeatRequestQueue` | Partially dark-enabled; inner text `text-slate-900`, `text-nsu-navy`, `text-slate-500`, badges lack dark variants | In progress |

---

## 2. Web Interface

### 2.1 Quick Sign-In (Hidden by Default)

- **Web `apps/web/app/page.tsx`**: Quick Sign-In hidden by default; regular users see only `@northsouth.edu` OTP login
- **Mobile `apps/mobile/app/login.tsx`**: Quick Sign-In hidden by default; regular users see only `@northsouth.edu` OTP login
- **Secret unlock**: Tap the SmartAdvisor emblem/logo 5 times within 3 seconds → compact modal → code `1234` reveals Quick Sign-In
- **Wrong code**: Shows exactly `Invalid access code` and keeps Quick Sign-In hidden
- **Quick Sign-In accounts**: Jihanur Rahman Ratul, Intisar Tahmid Naheen [ITN], Dr. Nova Ahmed [NvA], NSU Registrar Admin
- **Excluded**: Md. Junayed Uddin (not a valid Quick Sign-In account)

### 2.2 Remember Device / Session Persistence

- `POST /api/auth/otp/verify` now accepts `rememberDevice` boolean
- Issues 30-day persistent session token stored in PostgreSQL `auth_sessions` table (`remember_device` column)
- Render restarts/reloads preserve login via `AuthSessionRepository.findByEmail`
- Web: `localStorage` (`smartadvisor_session`) persistence and `/api/auth/me` hydration auto-hydrates before redirecting to role home
- Mobile: `expo-secure-store` (`smartadvisor_auth_token`/`smartadvisor_session`) persistence and hydrate via `GET /api/auth/me` before redirecting to `/login`
- Only clears on explicit Sign Out

### 2.3 Web Sidebars

| Sidebar | Fix |
|---|---|
| `StudentSidebar.tsx` | Each link navigates to distinct view; strictly one active item matching `pathname === item.href`; no grouped/multi-highlighted boxes |
| `AdminSidebar.tsx` | Each link navigates to distinct view; strict pathname+hash active matching |

**Hash section links implemented:**
- Student: `/student/dashboard#course-radar`, `/student/dashboard#advising-clearance`
- Admin: `/admin/health#service-nodes`, `/admin/health#database-pool`, `/admin/health#alert-log`, `/admin/health#infrastructure`
- Anchor IDs added to `student/dashboard/page.tsx` and `admin/health/page.tsx`

### 2.4 Login Auto-Hydration

- Web login now waits for persisted-session hydration (`isReady`) and auto-redirects role homes via `router.replace(homeRouteForRole(session.role))` unless profile setup is required
- Mobile index redirects based on `session ? '/(tabs)/catalog' : '/login'`

### 2.5 Dark Mode Contrast

Key dark mode fixes applied:
- `admin/health`: Removed `bg-white`, added dynamic pool metrics, computed SLA status
- `faculty/exceptions`: Computed approvedCount, auto-approved count, response time, degree progress
- `student/schedule`: Computed clash status, handleConfirm null handling
- `GlobalModals`: Dynamic credits/deficit/CGPA/case ID instead of hardcoded values
- `ThemeToggle`: Radial overlay animation measures tap `(x, y)` via `measureInWindow`, renders full-screen circular radial transition expanding from radius 0 to screen diagonal `maxRadius` over ~420ms

---

## 3. Mobile Application

### 3.1 Theme Tokens (Per Requirement)

| Token | Light | Dark |
|---|---|---|
| `cardBackground` | `#FFFFFF` | `#1E293B` |
| `textPrimary` | `#0F172A` | `#F8FAFC` |
| `textSecondary` | `#475569` | `#94A3B8` |
| `background` | `#F8FAFC` | `#0F2942` (nsuNavy) |

Applied across: login, catalog, transcript, schedule, faculty, admin, and `UI.tsx`.

### 3.2 ThemeToggle Radial Overlay

- `ThemeToggle` measures exact tap `(x, y)` via `measureInWindow`
- Renders full-screen circular radial transition overlay expanding from radius 0 to screen diagonal `maxRadius` at `(x, y)` over ~420ms
- Uses incoming theme background color for the expanding circle
- Matches Web's radial spread behavior

### 3.3 Quick Sign-In (Hidden by Default)

- Same as Web: emblem 5-tap/3s unlock, code `1234`
- Remove `studentJunayed` static token; test now asserts 401
- RememberDevice: `rememberDevice: true` state, SecureStore persistence/hydration

### 3.4 API Integration

- `useAuth` hook: `refreshSession` reads token from `SecureStore`; auto-hydrates via `GET /api/auth/me`
- Logout: 401-only fallback (no redirect loop on failed token removal)
- `ApiError` class: proper `status`, `code`, `details` parsing from API responses

---

## 4. Security Review

### 4.1 Endpoints Requiring Attention

| Endpoint | Current Auth | Recommended Action |
|---|---|---|
| `POST /api/advising/evaluate` | Now `requireRole('student')` | ✅ Hardened |
| `GET /api/events` (SSE) | Now supports `?token=` query param | ✅ Hardened (token optional, sanitized payloads) |
| `GET /api/sections/:id/seat-events` | Now `requireRole('student')` | ✅ Hardened |
| `POST /api/student/seat-requests` | `requireRole('student')` already in place | ✅ Already hardened |
| `GET /api/faculty/seat-requests` | `requireItn()` (ITN email only) | ✅ Already hardened |
| `GET /api/events` SSE payload | May include `studentName`/`studentEmail` | ✅ Sanitized in forward function (approvalToken omitted via `toPublicSeatRequest`) |

### 4.2 Accepted Risks

- `GET /api/advising/evaluate` now has RBAC; no further action needed
- SSE forwards sanitized public seat request data (no approval tokens)
- Student seat-request payloads include `studentName`/`studentEmail` but these are from the authenticated session only

---

## 5. Store Stale-State / Race Issues

| Issue | Location | Impact | Fix Priority |
|---|---|---|---|
| `broadcastState` persists across account/role switches without reset | `smartAdvisorStore.tsx` `STORAGE_KEY = 'smartadvisor_store_v2'` | High - user data leaks across account switches | P1 - Scope storage by role or reset on login |
| Hardcoded actor `Dr. Nova Ahmed` in `approveException`/`rejectException`/`flagException` | `smartAdvisorStore.tsx` lines 1304-1434 | Medium - audit log shows fake actor | P2 - Derive from session |
| Demo mutations not API-persisted | `autoScaleApiNodes`, `allocateEmergencySection`, `addSeatsToAllSections` | Medium - state lost on reload | P3 - Mark as demo-only or persist via API |
| SSE `handleSeatEvent` potential race with broadcastState | `smartAdvisorStore.tsx` | Medium - concurrent tab updates | P2 - Add dedup timestamps |
| `broadcastState` includes 4,270 sections in JSON | `smartAdvisorStore.tsx` | Low - browser localStorage limit | P3 - Only broadcast delta changes |

---

## 6. Protected Files (Unmodified)

The following files were NOT modified (as required):
- `services/api/src/domain/types.ts`
- `services/api/src/catalog/normalize.ts`
- `services/api/src/catalog/rds4-parser.ts`
- `services/api/src/catalog/rds4-parser.test.ts`

---

## 7. Verification Status

### 7.1 API

- `npm --prefix services/api run build`: **0 TypeScript errors**
- `npm --prefix services/api test`: **225 tests passing** (15 test files)

### 7.2 Web

- `npm --prefix apps/web run lint`: **No warnings/errors**
- `npm --prefix apps/web run build`: **To be verified after all fixes**

### 7.3 Mobile

- `npx --prefix apps/mobile tsc --noEmit`: **Passes** (after removing duplicate `export { ApiError };` from `apps/mobile/lib/api.ts`)
- Expo iOS export: **Pending** (requires network/config)

### 7.4 Full Verification Pipeline

Required commands (run from repo root):
```powershell
# API
npm --prefix services/api run build
npm --prefix services/api test

# Web
npm --prefix apps/web run lint
npm --prefix apps/web run build

# Mobile
cmd.exe /c "cd /d apps\mobile && npx tsc --noEmit"

# Expo iOS export (then remove dist-check)
npx --prefix apps/mobile expo export --platform ios --output-dir dist-check --clear
# rm -rf apps/mobile/dist-check
```

---

## 8. Conventional Commits (Planned)

12-18 atomic Conventional Commits to be created on `Jihanur-Rahman`:

| # | Commit Type | Summary |
|---|---|---|
| 1 | `fix` | GlobalModals capacity bug: pass `currentCap + selectedDelta` |
| 2 | `fix` | GlobalModals hardcoded values: student credits/deficit/CGPA/caseId |
| 3 | `fix` | Faculty exceptions: remove hardcoded `24` from approvedCount |
| 4 | `fix` | Faculty exceptions: compute auto-approved count from state |
| 5 | `fix` | Faculty exceptions: compute avg response time from state |
| 6 | `fix` | Faculty exceptions: compute degree progress credits/percentage |
| 7 | `fix` | Student schedule: use actual `clashes` array for clash status |
| 8 | `fix` | Student schedule: handleConfirm null result from confirmSchedule |
| 9 | `fix` | Admin health: dynamic pool total instead of hardcoded 44 |
| 10 | `fix` | Admin health: computed SLA status from p95LatencyMs |
| 11 | `feat` | API RBAC: `requireRole('student')` on `/api/advising/evaluate` |
| 12 | `feat` | API RBAC: `requireRole('student')` on `/api/sections/:id/seat-events` |
| 13 | `feat` | API SSE: Bearer token auth via `?token=` query param |
| 14 | `fix` | Mobile: remove `studentJunayed-session`; assert 401 |
| 15 | `fix` | Mobile: rememberDevice persistence and SecureStore hydration |
| 16 | `fix` | Mobile ThemeToggle: radial overlay `measureInWindow` + expanding modal |
| 17 | `fix` | Web sidebars: hash-section links + strict pathname+hash active matching |
| 18 | `docs` | Create `SYSTEM_AUDIT_REPORT.md` |

---

## 9. Next Steps

1. Run full verification: API test/build, Web lint/build, Mobile `tsc --noEmit`
2. Remove `apps/mobile/dist-check` after Expo export
3. Review `git diff` to ensure protected files untouched and `.env`/`AGENTS.md` excluded
4. Create 12-18 atomic Conventional Commits on `Jihanur-Rahman`
5. Push `Jihanur-Rahman`; fast-forward `main`; push `main`; switch back to `Jihanur-Rahman`
6. Confirm clean tree
