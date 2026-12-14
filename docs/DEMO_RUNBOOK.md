# Demo Runbook & Beginner's Step-by-Step

> **Who this is for:** you, tonight, on a Windows machine, with limited time before a faculty update.
> **Golden rule:** you do not need to finish the project to demo well. You need a *working, honest* vertical slice and a credible plan for the rest.
>
> Companion doc: [`BUILD_ROADMAP.md`](./BUILD_ROADMAP.md) holds the deep technical plan.
> This file holds *what you personally do, in order*.

---

## Part 0 — The honest framing

### What is real today (verified)

| Thing | Evidence |
| :--- | :--- |
| Web app builds cleanly | `npx next build` → ✓ Compiled successfully, 12/12 static pages |
| It has **8 working screens** | `/`, `/login`, `/student/dashboard`, `/student/schedule`, `/faculty/exceptions`, `/faculty/courses`, `/faculty/rules`, `/admin/health`, `/admin/escalations` |
| Screens are genuinely interactive | Real handlers verified in source: `simulateSurgeSpike`, `simulateSectionFull`, `resetDemoState`, `acknowledgeIncident`, `Auto-Scale API Nodes (+2)`, `Expand Capacity (Rule 8.4)`, `Confirm Capacity` |
| Cross-tab sync works | `BroadcastChannel('smartadvisor-sync')` + `localStorage` in `smartAdvisorStore.tsx` |
| API + worker tests pass | 2/2 and 3/3 Vitest tests, run locally |
| Docker stack defined | Postgres 16 + Redis 7 + API, all health-checked |

### What is demo-only (be honest if asked)

| Thing | The honest sentence to say |
| :--- | :--- |
| All data lives in the browser | "The UI is connected to a reactive store, not yet to the database. Wiring is Phase 3–6." |
| Nothing reads from Postgres | "The database container is up and the schema is designed; the repository layer is next." |
| RDS4 course data is hardcoded | "We have 6 courses from our Figma spec. Live RDS4 sync needs an export — the site blocks automated access via Cloudflare." |
| Mobile app is not on this branch | "The Flutter build is on my teammate's branch and merges at Phase 6." |

> [!IMPORTANT]
> If you claim the web app talks to a database, you will be asked one follow-up question and it will fall apart. The features above are genuinely impressive **as a UI prototype** — present them that way and you look competent. Overclaim and you look careless.

### What you can realistically finish tonight

- ✅ **Ready now:** working demo, build passes, docs written.
- ⏱️ **1–2 hours:** commit + push so CI runs green (this is the single highest-value thing you can do).
- ⏱️ **1 hour, optional:** merge the Flutter branch so you can *show* the mobile UI too.
- ❌ **Not tonight:** database wiring, RDS4 ingestion, auth, real-time backend.

---

## Part 1 — Step-by-step for right now

### Step 1 — Commit and push your work (do this first)

Right now your report and roadmap exist only on your laptop. If anything goes wrong, they are gone. Push first.

Open a terminal in the project folder and run these **one at a time**:

```powershell
git status
```
You should see `PROJECT_OVERVIEW.md` modified, plus `data/` and `docs/` untracked.

```powershell
git add PROJECT_OVERVIEW.md docs data
```

```powershell
git commit -m "docs: add build roadmap, demo runbook and RDS4 data inbox"
```

```powershell
git push
```

**Then:** open your repo on GitHub → **Actions** tab. Four jobs should run: `Backend CI`, `Web App CI`, `Mobile App CI`, `Docker Smoke Test`.

> [!TIP]
> If `Mobile App CI` fails, that is **expected and fine** — mobile on this branch is still a starter and unrelated to your web demo. Note it and move on. Do not spend the evening on it.

---

### Step 2 — Run the web app and click through it yourself

You cannot demo something you have not personally clicked. Do this now.

```powershell
cd apps\web
npm run dev
```

Wait for `ready - started server on 0.0.0.0:3000`, then open **http://localhost:3000** in your browser.

Click this exact path and confirm each step works:

1. **`/`** — you see the dark navy hero and the login card with **Student / Faculty / IT Admin** tabs.
2. Click **Student** → sign in → you land on **`/student/dashboard`**.
3. Find the **Live Seat Radar** table. Click **`+ Stage`** on a course.
4. Watch the right-hand **My Selection / Spring 2025 Draft Plan** panel update.
5. Try to stage something that causes a clash → a **clash warning** should appear.
6. Go to **`/student/schedule`** → see the 5-day grid.

**Keep `npm run dev` running in that terminal.** You'll need it for the demo.

---

### Step 3 — Rehearse the cross-tab wow moment

This is your strongest 30 seconds. It proves "real-time sync" in a way slides cannot.

1. Open **two browser windows** side by side (not tabs — two windows, so both are visible).
2. Window A: `http://localhost:3000/student/dashboard`
3. Window B: `http://localhost:3000/faculty/courses`
4. In Window B, click **`Expand Capacity (Rule 8.4)`** → then **`Confirm Capacity`**.
5. **Look at Window A.** The seat count updates within a fraction of a second.

If that works, you have a genuinely good demo. Practise saying out loud:

> "Faculty just expanded capacity in one window — and the student's seat count updated live in the other, with no refresh. That's the Redis-style pub/sub channel our backend will replace in Phase 4."

---

### Step 4 — Practise the Demo Controls popover

In the header there is a **Demo Controls** button. Open it and confirm these three work:

- **Simulate Surge Spike** → hospital-style metrics jump on `/admin/health`
- **Simulate Section Full** → a section drops to 0 seats
- **Reset Demo State** → everything returns to normal

> [!WARNING]
> **Always click `Reset Demo State` at the end of every rehearsal.** Otherwise you walk into the demo with a section already full and your first "wow" moment is dead.

Also confirm **`/admin/health`** → **`Auto-Scale API Nodes (+2)`** actually drops the p95 latency below the SLA line. That's a great visual.

---

### Step 5 — Write your 3-minute script on paper

Beginners ramble. A script prevents it. Fill in this template and keep it beside your laptop:

```
1. PROBLEM (20s)
   "NSU registration crashes at launch minute. Students lose seats to race
    conditions and file manual exception forms that take days."

2. WHAT WE BUILT (30s)
   "SmartAdvisor: a reactive advising portal. Four roles — student, faculty,
    IT admin. Live seat radar, automatic prerequisite checks, faculty exception
    queue, and an operations dashboard."

3. LIVE DEMO (90s)  ← the important part
   - Student stages a course            (10s)
   - Clash / prerequisite alert fires   (15s)
   - Faculty expands capacity           (20s)
   - Switch to other window → live sync (20s)
   - Admin auto-scale fixes latency     (25s)

4. WHAT'S NEXT (25s)
   "Phase 1: Postgres schema and repository layer. Phase 2: RDS4 course
    ingestion. Phase 3: auth and API. The roadmap is committed in docs/."

5. ONE LIMITATION, STATED CONFIDENTLY (15s)
   "Right now the frontend is wired to a reactive store, not the database.
    That's deliberate — we proved the UX first. The API contract and schema
    are already designed."
```

---

## Part 2 — Optional: show the mobile app too

**Only do this if Steps 1–5 are complete.** It's a nice-to-have, and a broken merge on demo day is worse than no mobile demo.

The full Flutter app lives on `MD.-Sarafat-Hossin-Talukder-Asif` (+4,339 lines, 17 files). Verified merge risk is **low**: it touches only `apps/mobile/**` and `PROJECT_OVERVIEW.md`.

```powershell
git checkout -b merge-mobile
git merge origin/MD.-Sarafat-Hossin-Talukder-Asif
```

If there's a conflict in `PROJECT_OVERVIEW.md`, keep **both** sides (our new structure block + their changes), then:

```powershell
git add PROJECT_OVERVIEW.md
git commit -m "merge: bring in full Flutter mobile app"
git push -u origin merge-mobile
```

Then open a Pull Request on GitHub and let CI prove it before merging to `Jihanur-Rahman`.

> [!CAUTION]
> Flutter is **not installed on your machine** (`flutter` is not on PATH — verified). You cannot run the mobile app locally. If you want to *show* it tomorrow, you either install Flutter tonight (~30–45 min) or present screenshots/code instead.

---

## Part 3 — What to say when he asks hard questions

| He asks | You say |
| :--- | :--- |
| "Where's the database?" | "Schema and repository interfaces are designed — section §4 of the roadmap. Prisma is confined behind ports so it stays swappable. Wiring is Phase 1." |
| "Is this real course data?" | "Six courses from our Figma spec. Live RDS4 ingestion is Phase 2 and needs a human-exported file, because the site blocks automated access with a Cloudflare challenge." |
| "Does it actually prevent double-booking?" | "Not yet implemented — that's the `SELECT ... FOR UPDATE` seat ledger in Phase 1. The UI already models the states it will drive." |
| "Why is the mobile app missing?" | "It's on Sarafat's branch, merging now. Web came first because it's the fastest surface to validate the UX." |
| "What did *you* build?" | Answer truthfully and specifically about your own branch: the CI/CD pipeline, monorepo skeleton, the web portals. |

### What NOT to do

- ❌ Do not say "it's finished."
- ❌ Do not demo a feature you have not clicked yourself in the last hour.
- ❌ Do not let him drive the mouse. You drive; he asks questions.
- ❌ Do not apologise for the prototype. State the limitation once, confidently, and move to the plan.

---

## Part 4 — Tonight's checklist

Print or copy this. Tick as you go.

- [ ] **Step 1** — `git add` + `commit` + `push` the docs
- [ ] **Step 1b** — Check the GitHub Actions tab; note which jobs are green
- [ ] **Step 2** — `npm run dev`, click through all 8 routes yourself
- [ ] **Step 3** — Two-window cross-tab sync rehearsal *(the wow moment)*
- [ ] **Step 4** — Demo Controls popover: each of the 3 buttons + `Reset Demo State`
- [ ] **Step 4b** — Confirm `Auto-Scale API Nodes (+2)` drops p95 below the SLA line
- [ ] **Step 5** — Write the 3-minute script on paper; say it out loud twice
- [ ] **Optional** — Merge the Flutter branch if time permits
- [ ] **Before bed** — `Reset Demo State`, close the dev server, sleep

---

## Part 5 — After the demo: how to actually finish

The full phased plan is [`BUILD_ROADMAP.md`](./BUILD_ROADMAP.md) §6. Short version:

| Phase | What | Blocked on |
| :--- | :--- | :--- |
| **P0** | Root workspace, `.env.example` | Nothing — start here |
| **P1** | Postgres schema + repository ports (Prisma behind interfaces) | Nothing |
| **P2** | RDS4 ingestion | **You must save the page into `data/inbox/`** |
| **P3** | REST API + auth/RBAC | P1 |
| **P4** | Rule engine in `packages/domain` + WebSocket | P3 |
| **P5** | Real worker execution | P3 |
| **P6** | Web + mobile wired to the API | P3, P5, mobile merge |
| **P7** | Live metrics for admin dashboard | P5 |

**For you specifically, as a beginner, the order is:**

1. Get P0 + P1 done with my help — that's mostly schema and tests, low risk.
2. Save the RDS4 page into `data/inbox/` — this unblocks P2 and is entirely on you.
3. Do the phases in order. Do not skip to P6 because it looks like the "real" integration; it depends on P3–P5 existing.

### Resuming with a different account

The roadmap's **§8 Resume Protocol** exists for exactly this. In a fresh session, say:

> "Read `docs/BUILD_ROADMAP.md` §6 and resume at the first unchecked box. Here is my current `git status`: …"

That gives a new session everything it needs without re-reading the codebase.
