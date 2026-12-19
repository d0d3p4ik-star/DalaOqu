# Deployment

DalaOqu has three runtime parts plus one optional service:

| Part | Where | Notes |
|---|---|---|
| **Web app + REST API** (`apps/web`, Next.js) | Vercel (Hobby for personal/demo use) or any Node.js host | Stateless; all state in PostgreSQL. Never executes student code. |
| **PostgreSQL** | Neon (Free plan for development) or any PostgreSQL ≥ 14 | Single source of truth (rooms, timers, attempts, verdicts, sessions, rate limits). |
| **Judge Worker** (`apps/judge-worker`, Docker) | A VM / server with Docker (school server, cloud VM) | Executes untrusted code in a hardened container. Must be reachable from the web app over HTTPS. |
| Gemini API (optional) | Google AI Studio key | Only for AI drafts of problems; manual creation always works. |

> Deploying the frontend alone does **not** make the platform work: exams need the database and a
> reachable Judge Worker.

## 1. Database (Neon)

1. Create a Neon project and database.
2. Copy two connection strings:
   * `DATABASE_URL` — the **pooled** URL, add `?sslmode=require&pgbouncer=true&connection_limit=5`;
   * `DIRECT_URL` — the **direct** (non-pooled) URL with `?sslmode=require` (used for migrations).
3. Apply migrations from your machine (or CI):
   ```bash
   DATABASE_URL=... DIRECT_URL=... npm run db:migrate
   ```
4. Create the Super Admin **once** (see §4).

## 2. Judge Worker

On a Linux host with Docker:

```bash
git clone <repo> dalaoqu && cd dalaoqu
cp .env.example .env            # set JUDGE_WORKER_SECRET (openssl rand -base64 48)
docker compose up -d --build judge-worker
curl http://127.0.0.1:4100/health
```

Expose it to the web app through a TLS reverse proxy (Caddy / nginx) at e.g. `https://judge.example.org`.
Requests are HMAC-signed, but use HTTPS anyway so source code and tests are not sent in clear text.
Keep the worker host free of other sensitive services and block outbound internet traffic from the
worker network (see `docs/judge-worker.md`, “Remaining risks”).

The compose file applies the required hardening (read-only FS, dropped capabilities, `no-new-privileges`,
pids/memory/CPU limits). Platforms that do not allow these settings (many free PaaS offerings) cannot
provide per-job user separation; the worker then logs a warning — do not use such a setup for real exams.

## 3. Web app (Vercel)

1. Import the repository in Vercel. **Root Directory:** `apps/web` (Framework: Next.js). Vercel installs
   the npm workspaces from the repository root.
2. Environment variables (Production; **never** prefix secrets with `NEXT_PUBLIC_`):

   | Variable | Value |
   |---|---|
   | `DATABASE_URL`, `DIRECT_URL` | from Neon |
   | `SESSION_SECRET` | `openssl rand -base64 48` (≥ 32 chars) |
   | `NEXT_PUBLIC_APP_URL` | `https://your-domain` |
   | `JUDGE_WORKER_URL` | `https://judge.example.org` |
   | `JUDGE_WORKER_SECRET` | same value as on the worker |
   | `GEMINI_API_KEY` | optional (see §5) |
   | `GEMINI_MODEL` | optional, default `gemini-2.5-flash` |
   | `SMTP_URL`, `MAIL_FROM` | optional, for password-reset e-mails |

3. Deploy. The build runs `prisma generate` and `next build`.
4. Check: open `/login`, sign in as Super Admin and confirm **Platform settings → Integrations** lists the
   Judge Worker as configured. Live reachability is shown to teachers (overview, live room and
   **Settings → Services**) and via `GET /api/v1/judge/health`.

`SUPER_ADMIN_*` variables are only needed where you run the bootstrap script, not on Vercel.

## 4. Super Admin initialisation

Run once, from a trusted machine with `DATABASE_URL` pointing at production:

```bash
SUPER_ADMIN_EMAIL=owner@your-domain \
SUPER_ADMIN_INITIAL_PASSWORD='<12+ chars, not a common password>' \
npm run bootstrap:admin
```

* The password is hashed with Argon2id; the account must change it at first login.
* A second run prints “already exists — bootstrap is disabled” and changes nothing; the database also
  enforces a single Super Admin with a partial unique index.
* Enable TOTP MFA for this account in **Account → Two-factor authentication**.
* Remove `SUPER_ADMIN_INITIAL_PASSWORD` from your shell history / CI after use.

## 5. Gemini (optional)

1. Create a **new** API key in Google AI Studio (any key that appeared in earlier drafts or chats must be
   treated as compromised — revoke it and do not reuse it).
2. Set `GEMINI_API_KEY` only in the server environment (Vercel env vars / `.env`). It is used exclusively
   by server routes; it never appears in client bundles or browser requests.
3. Super Admin → Platform settings: toggle AI generation and the per-teacher daily limit.

If the key is missing or the provider fails, `/api/v1/ai/*` returns `AI_UNAVAILABLE` and the UI points
teachers to manual creation.

## 6. School onboarding

1. Super Admin → **Schools → New school** (name, unique identifier, city, country, contact e-mail,
   optional licence and expiry).
2. **Access keys → Generate**: one *school access key* and one or more *teacher invitation keys*
   (single-use by default; multi-use with an activation limit; optional expiry). Raw keys are shown
   **once** — copy them and send them to the school through a trusted channel.
3. The school status becomes `ACTIVE` with the first teacher registration (or activate it manually).

## 7. Teacher registration

Teachers open `/register`, enter full name, e-mail, username, password (twice), the school access key and
their invitation key. Keys are validated and redeemed in one database transaction; the teacher lands in
the teacher area. Suspended/expired schools cannot accept registrations.

## Free-tier limitations (honest list)

* Neon Free: compute auto-suspends when idle — the first request after a pause takes longer; storage and
  compute hours are limited.
* Vercel Hobby: intended for personal, non-commercial use; check the current terms before using it for a
  school or commercially. Serverless functions have execution time limits; DalaOqu avoids long requests by
  polling (2–3 s) instead of background jobs.
* Free/cheap VMs for the worker may be slow or restarted; while the worker is down, submissions wait in
  the queue (teachers see “Judge unavailable”) and are judged after it comes back.
* None of this is a production uptime guarantee. For important exams use paid tiers or school hardware,
  test the full flow beforehand and keep the worker close to students' time zone.

## Local development

See the main `README.md` (“Run locally”).
