# Roles and permissions

DalaOqu has exactly three account roles plus anonymous examination participants.
All checks happen on the server (`apps/web/lib/server/rbac.ts` and per-resource
ownership checks); frontend route guards are only a convenience.

| Role | How it is created | Scope |
|---|---|---|
| `SUPER_ADMIN` | `npm run bootstrap:admin` (server-side script, refuses to run twice). The database has a partial unique index allowing **one** Super Admin. Public registration is impossible. | The whole platform. |
| `TEACHER` | `POST /auth/register/teacher` with a valid **school access key** and **teacher invitation key** of the same school. | Own school only; own classes, problems, assessments, rooms. |
| `STUDENT` | Created by a teacher for a roster student (`createAccounts` / “Create login”), temporary password shown once. Optional — students can take exams without an account. | Own exams, own submissions, own results. |
| participant | `POST /rooms/{code}/join` — server-generated participant id + random token in an HTTP-only cookie. The display name is **never** used for authorisation. | One room; own state and submissions. |

## Permission matrix

| Capability | Super Admin | Teacher | Student | Participant |
|---|:-:|:-:|:-:|:-:|
| Create / edit / suspend schools, licences | ✓ | | | |
| Generate / revoke access keys and invitations (raw key shown once) | ✓ | | | |
| Suspend teachers, reset teacher passwords | ✓ | | | |
| Platform statistics, audit log, platform settings | ✓ | | | |
| Classes, CSV import, student logins | | own | | |
| Problem library (own + colleagues' published) | | school | | |
| Hidden tests, reference solutions, teacher notes | | author only | never | never |
| Assessments, templates, rooms, timer control | | own | | |
| Submission monitor, source code of submissions | | own assessments | | |
| Results, exports, analytics, similarity review | | own assessments | | |
| AI problem generation | | ✓ (if enabled) | | |
| Join room, write code, run, submit | | | ✓ (via join) | ✓ |
| Own submissions and result screen | | | ✓ | ✓ |
| Leaderboard | | always | if teacher enabled | if teacher enabled |

## Tenant isolation

* Every teacher-owned query filters by `schoolId` **and** owner (`teacherId` / `authorId`); resources of
  other schools return **404** (no existence oracle).
* Colleagues in the same school can read each other's **published** problems (statement and samples
  only) and copy them — copies never include hidden tests or the reference solution.
* Student-facing problem data uses an explicit field selection (`studentProblemSelect`) that contains
  only public fields and sample tests.

## School status

`ACTIVE`, `PENDING`, `SUSPENDED`, `EXPIRED` (an active school past `expiresAt` is treated as expired).
For a non-active school, `requireTeacher({ write: true })` refuses every creating/publishing/starting
action with `SCHOOL_SUSPENDED`, new teacher registrations fail and new participants cannot join;
history remains readable and nothing is deleted. Running rooms can still be paused/ended.

## Sessions

* `dq_session`: random 256-bit token, stored as SHA-256 in the `Session` table, HTTP-only, `SameSite=Lax`,
  `Secure` on HTTPS. Lifetime: 12 h (Super Admin), 7 days (others). Revocable (logout, “sign out other
  sessions”, password change, suspension).
* CSRF: every mutating request must carry `x-dalaoqu-csrf: 1` (not settable by cross-site forms; blocked
  by CORS for cross-origin scripts) and a matching `Origin` when present.
* Passwords: Argon2id (m=19 MiB, t=2, p=1). Lockout after 5 failures for 15 minutes; DB-backed rate
  limits per IP and identifier. Optional TOTP MFA (secret encrypted with AES-256-GCM).
