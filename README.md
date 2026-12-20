# DalaOqu

**Multi-school programming examination & assessment platform** — C++ and Python exams in the browser,
automatic judging in an isolated worker, server-authoritative timers, Codeforces-style submission
monitoring, analytics, Russian, Kazakh and English interface.

Powered by Amir Yermayan • DalaOqu

---

## Contents

* [Architecture](#architecture) · [Project structure](#project-structure)
* [Run locally](#run-locally) · [Tests](#tests) · [Production build](#production-build)
* [Status: implemented / needs configuration / not implemented](#status)
* [Known limitations](#known-limitations)
* Docs: [deployment](docs/deployment.md) · [REST API](docs/api/README.md) · [OpenAPI](docs/openapi.yaml) ·
  [errors](docs/api/errors.md) · [roles & permissions](docs/roles.md) · [Judge Worker](docs/judge-worker.md)

## Architecture

```
Browser ──HTTPS──▶ Next.js (apps/web): UI + REST API /api/v1 ──▶ PostgreSQL (Neon)  ← single source of truth
                         │  HMAC-signed HTTP
                         ▼
                   Judge Worker (apps/judge-worker, Docker): compiles & runs C++/Python with limits
                         (returns raw execution data — never verdicts or points)
                   Gemini API (optional, server-side only): draft problems for teacher review
```

* No student code ever runs in the browser, in Next.js or in Vercel functions.
* No in-memory state in the web app: rooms, timers, attempts, verdicts, sessions and rate limits live in
  PostgreSQL. Real-time views poll every 2–3 s (`lib/client/hooks.ts`), replaceable by WebSockets later.
* The web backend is the authority for attempts (transaction + row lock + idempotency keys), verdicts
  (compares outputs with private expected outputs), scoring and the exam timer.

## Project structure

```
apps/
  web/                    Next.js 15 App Router (TypeScript, Tailwind 4, Framer Motion, Monaco)
    app/(public)/         landing, features, how it works, about, privacy, terms
    app/(auth)/           login, teacher registration, password recovery
    app/admin/            DalaOqu Control Center (Super Admin)
    app/teacher/          teacher area (classes, problems, AI, assessments, rooms, submissions, results, analytics)
    app/student/          registered student area
    app/join, app/exam    participant join, waiting room, exam IDE, result screen
    app/api/v1/           REST API (119 operations)
    lib/server/           auth, RBAC, sessions, rate limits, audit, domain services, judge client, Gemini
    components/           UI kit, exam IDE, teacher components, public site
    locales/{ru,kk,en}/   complete Russian (default), Kazakh and English dictionaries
    public/brand/         DalaOqu yurt symbol (unchanged original in brand/original/)
  judge-worker/           HMAC-authenticated execution service + Dockerfile
packages/
  database/               Prisma schema, migrations (custom SQL: single Super Admin, append-only audit)
  shared/                 judge protocol, verdict aggregation, scoring, timer, CSV, similarity, limits
scripts/                  local DB, Super Admin bootstrap, demo seed, e2e runner, i18n check, brand prep
tests/                    unit tests and isolated end-to-end HTTP tests
docs/                     OpenAPI and documentation
```

## Run locally

Requirements: Node.js ≥ 20.11 (tested with 24), npm ≥ 10. For judging: Docker **or** (development
only) local `g++` and `python3`.

```bash
npm install
cp .env.example .env                 # fill in SESSION_SECRET, JUDGE_WORKER_SECRET, SUPER_ADMIN_* …
npm run db:local                     # terminal 1: PostgreSQL on :54329 (no install needed)
npm run db:migrate                   # apply migrations
npm run bootstrap:admin              # create the single Super Admin (once)
npm run dev:worker                   # terminal 2: Judge Worker on :4100
npm run dev                          # terminal 3: http://localhost:3000
```

* Judge Worker: on Linux use Docker (`docker compose up -d --build judge-worker`). On Windows/macOS
  without Docker set `JUDGE_UNSAFE_LOCAL_MODE=true` and, if needed, `JUDGE_GPP_PATH` / `JUDGE_PYTHON_PATH`
  — this mode has **no sandbox** and is refused in production.
* Optional sample data: `npm run seed:demo` creates one clearly labelled demo school with a teacher
  (random password printed once), a class, three published problems and a published assessment.
* Generate secrets: `node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"`.

Onboarding a school (Super Admin → Schools → Access keys) and teacher registration are described in
[docs/deployment.md](docs/deployment.md#6-school-onboarding).

## Tests

```bash
npm run test        # unit: scoring, verdicts, timer, judge protocol, CSV, similarity, ru/kk/en parity
npm run test:all    # unit + end-to-end: starts its own PostgreSQL, migrations, bootstrap, worker and Next.js
node scripts/check-i18n.mjs   # every translation key used in the UI exists in ru, kk and en
```

Latest results on the development machine (Windows 11, Node 24, judge in unsafe local mode):

* Unit tests: **58 / 58 passed**.
* End-to-end HTTP suite (`tests/e2e/api.e2e.test.ts`): **53 / 53 passed** — authentication and lockout,
  CSRF, single Super Admin (DB constraint), append-only audit log, key generation/redemption (invalid,
  revoked, expired, single- and multi-use, school mismatch), school isolation, suspended school and
  teacher, session expiry, rate limiting, problems with Python and C++ reference runs on the judge,
  publish checks, assessments (create/edit/publish/duplicate/history), rooms, joining, waiting room,
  timer start/pause/resume/end, hidden-test protection, custom run, scoring (WA→CE→AC = 1, AC = 3),
  attempt limits, concurrent submissions and idempotent retries, submission privacy, monitor filters,
  integrity events, hidden leaderboard, reconnection with rejoin code, final results without answers,
  CSV exports, analytics, automatic end at expiry with auto-submission, registered student accounts,
  Gemini-unavailable fallback, ru/kk/en pages, worker-unavailable queueing.
* Judge Worker smoke test (direct HMAC calls): accepted, wrong output, compile errors (C++/Python),
  runtime error, time limit, output limit, bad signature (401), invalid schema (422), duplicate job (409).

## Production build

```bash
npm run build          # prisma generate + next build — passes (types checked, 90 routes)
npm run build:worker   # esbuild bundle of the worker (the Docker image builds it too)
```

Deployment (Vercel + Neon + Docker worker + optional Gemini): [docs/deployment.md](docs/deployment.md).

## Status

### Fully implemented (and exercised by tests or in the browser)

* Three roles (Super Admin, Teacher, Student) + anonymous participants with server-issued cookies;
  Argon2id passwords, DB sessions, CSRF protection, lockout, rate limits, forced password change,
  password recovery tokens, optional TOTP MFA, session revocation.
* Single Super Admin via bootstrap script (DB-enforced), DalaOqu Control Center: overview, schools,
  teachers, students, access keys (hashed, shown once), licences, append-only audit log, platform settings.
* Teacher registration with school access key + invitation key (transactional redemption).
* School status enforcement (suspended/expired = read-only, data preserved).
* Classes, CSV import with preview/validation, optional student logins.
* Problem library & editor: hidden tests, reference solution, notes, starter code, variants,
  static validation, reference run on the judge, publish-after-approval, colleague sharing without
  private data, student preview.
* Assessments: all required settings (duration presets/custom, attempts 1/2/3/5/unlimited, scoring
  modes, randomisation, variants, leaderboard visibility, reveal solutions — off by default, auto-submit,
  integrity options, class, availability window, practice mode, templates), duplicate, delete, history.
* Rooms with unique `DALA-######` codes, QR code, invite link, waiting room, scheduled start,
  server-authoritative timer (start/pause/resume/end, refresh/reconnect safe, 5/1-minute warnings,
  automatic end and auto-submission), reconnection with a rejoin code.
* Monaco IDE (self-hosted, C++/Python, dark theme, drafts autosaved to server + browser, reset,
  custom-input run, confirmed submit, resizable console, shortcuts).
* Codeforces-style live monitor, per-participant drawer, submission detail (source, compiler output,
  runtime error, per-test verdicts), filters, CSV exports.
* Server-side attempt counting and scoring (default 3/2/1/0), INTERNAL_ERROR refunds.
* Final result screen with localised encouraging messages, no answers by default.
* Integrity observations (fullscreen request, tab/focus/fullscreen-exit, large paste), escalating
  warnings, teacher notifications in the live room, review flags.
* Results ranking, analytics (assessment, class, student, topics, compile errors, distributions),
  similarity indicator for teacher review.
* Public website (12-section landing, features, how it works, about, privacy, terms) with the
  required attribution and the DalaOqu yurt symbol.
* Complete Russian, Kazakh and English localisation (key parity enforced by tests).
* REST API `/api/v1` (119 operations) and OpenAPI 3.1 documentation of every implemented endpoint.

### Implemented but requires external configuration

* **Judge Worker container isolation** — `Dockerfile` and `docker-compose.yml` are provided, but Docker was
  not available on the development machine, so the container image and its Linux-only code paths
  (`prlimit`, `/usr/bin/time`, per-job UIDs) were **not built or executed here**. All judge tests ran in
  unsafe local mode. Build and verify the image on a Linux host before real exams.
* **Gemini AI generation** — needs `GEMINI_API_KEY`; only the "AI unavailable" path was tested (no key was
  used). Use a newly created key; earlier draft keys must be considered compromised.
* **Password-reset e-mail** — needs `SMTP_URL` and `MAIL_FROM`.
* **Neon / Vercel** — the app was developed and tested against local PostgreSQL 18; deployment to Neon and
  Vercel was not performed (instructions in `docs/deployment.md`).

### Not implemented (yet)

* Completion certificates (optional feature).
* Extending the time of a running exam (pause/resume/end are available).
* WebSockets/SSE (polling is used by design for the MVP).
* E-mail/SMS notifications to teachers (notifications are shown in the live room).
* Automatic generation of problem variants with different data (variants are created by copying and
  editing; AI can generate new problems).

## Known limitations

* Browser fullscreen is not an OS lockdown; integrity events are observations, not proof of cheating.
* A container is not a VM — see `docs/judge-worker.md` for remaining risks and network isolation.
* Free tiers (Neon Free, Vercel Hobby, small VMs) can sleep or restart; there is no production uptime
  guarantee. While the worker is down, submissions are queued and judged later.
* Unsafe local judge mode measures wall-clock time (includes interpreter start-up), so time limits are
  approximate there; container mode measures CPU time.
* A local PostgreSQL cluster created before the `builtin C.UTF-8` locale setting (initialised with locale
  `C`) does not fold Cyrillic case in searches; recreate it (`.data/postgres-54329`) to get
  Unicode-aware case-insensitive search. New clusters and docker-compose use `C.UTF-8`.

## Brand

The original yurt symbol is used unchanged (`apps/web/public/brand/original/`); the web-optimised
copies are lossless trims of the originals (`npm run brand:prepare`). DalaOqu has its own typographic
wordmark.

## License

Proprietary. © 2026 Amir Yermayan. All rights reserved. See [LICENSE](LICENSE).
