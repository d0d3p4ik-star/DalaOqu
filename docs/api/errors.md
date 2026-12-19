# Error reference

Every error uses the same envelope:

```json
{ "success": false, "error": { "code": "VALIDATION_ERROR", "message": "Invalid request", "details": [] } }
```

`message` is for developers (English). User interfaces show localised texts keyed by `code`
(`apps/web/locales/{ru,kk}/errors.json`). `details` carries extra context
(e.g. `[{ "path": "email", "message": "INVALID_EMAIL" }]` for validation errors, publish issues).

## Generic

| HTTP | Code | When |
|---|---|---|
| 400 | `BAD_REQUEST` | Malformed JSON body. |
| 401 | `UNAUTHENTICATED` | No valid session / participant cookie. |
| 403 | `FORBIDDEN` | Authenticated but not allowed (role, ownership). Other schools' resources return 404 instead, so existence is not revealed. |
| 403 | `CSRF_FAILED` | Mutating request without `x-dalaoqu-csrf: 1` or with a foreign `Origin`. |
| 404 | `NOT_FOUND` | Resource missing or not visible to the caller. |
| 409 | `CONFLICT` | Unique constraint (duplicate slug, class name …) or concurrent change. |
| 413 | `PAYLOAD_TOO_LARGE` | Request body above the endpoint limit (256 KB default; 8 MB for problems with tests). |
| 422 | `VALIDATION_ERROR` | Zod validation failed; `details` lists fields. |
| 429 | `RATE_LIMITED` | Rate limit exceeded (login, registration, joins, runs, submissions, AI…). |
| 500 | `INTERNAL_ERROR` | Unexpected server error (logged server-side, never exposes internals). |

## Authentication & accounts

| HTTP | Code | When |
|---|---|---|
| 401 | `INVALID_CREDENTIALS` | Wrong identifier or password (uniform response, no enumeration). |
| 403 | `ACCOUNT_LOCKED` | 5 failed logins → locked for 15 minutes. |
| 403 | `ACCOUNT_SUSPENDED` | Account suspended by the Super Admin. |
| 401 | `MFA_REQUIRED` | TOTP code required for this account. |
| 401/422 | `MFA_INVALID` | Wrong TOTP code. |
| 403 | `PASSWORD_CHANGE_REQUIRED` | First login (or temporary password) — change the password first. |
| 422 | `INVALID_RESET_TOKEN` | Reset token unknown, used or expired. |
| 409 | `EMAIL_TAKEN` / `USERNAME_TAKEN` | Registration / profile conflicts. |

## Schools & keys

| HTTP | Code | When |
|---|---|---|
| 422 | `INVALID_SCHOOL_KEY` | School access key unknown, revoked, expired or exhausted. |
| 422 | `INVALID_INVITATION_KEY` | Teacher invitation key unknown, revoked, expired or exhausted. |
| 422 | `KEY_SCHOOL_MISMATCH` | The two keys belong to different schools. |
| 403 | `SCHOOL_SUSPENDED` | School is suspended/expired: read-only, nothing new can be created, published or started. |
| 403 | `SCHOOL_NOT_ACTIVE` | Registration into a non-active school, or licence seat limit reached. |

## Examinations

| HTTP | Code | When |
|---|---|---|
| 404 | `ROOM_NOT_FOUND` | Unknown room id / code. |
| 409 | `ROOM_CLOSED` | Room ended, full, outside its availability window; or the participant finished/left. |
| 409 | `ROOM_NOT_RUNNING` | Action needs a running room (e.g. waiting or paused). |
| 409 | `INVALID_TRANSITION` | Timer transition not allowed (e.g. pause a waiting room). |
| 403 | `REGISTRATION_REQUIRED` | The assessment requires a signed-in student account. |
| 403 | `NOT_IN_CLASS` | Signed-in student is not in the class assigned to the assessment. |
| 409 | `ATTEMPT_LIMIT_REACHED` | No attempts left for this problem (counted on the server). |
| 409 | `ALREADY_SOLVED` | Problem already accepted; further submissions are not counted. |
| 409 | `SUBMISSION_PENDING` | Previous submission still being judged (prevents concurrent double attempts). |

## Content

| HTTP | Code | When |
|---|---|---|
| 422 | `PROBLEM_NOT_READY` | Problem cannot be published or tested (`details` lists issues). |
| 422 | `ASSESSMENT_NOT_READY` | Assessment cannot be published / opened (`details` lists issues). |
| 409 | `ASSESSMENT_LOCKED` | Change refused because students joined or a room is running. |

## External services

| HTTP | Code | When |
|---|---|---|
| 503 | `AI_UNAVAILABLE` | Gemini not configured, disabled, or the provider failed (provider details are never returned). |
| 422 | `AI_INVALID_OUTPUT` | The AI response did not match the expected schema. |
| — | `JUDGE_UNAVAILABLE` | Not an HTTP error: reported in job/run state (`lastError`, `workerUnavailable`). Submissions stay queued and are judged when the worker is back. |
