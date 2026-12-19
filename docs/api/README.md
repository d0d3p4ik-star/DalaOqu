# DalaOqu REST API

* Base path: `/api/v1` (versioned; a future `/api/v2` can live alongside).
* Full specification: [`docs/openapi.yaml`](../openapi.yaml) (OpenAPI 3.1, every implemented endpoint).
* Errors: [`errors.md`](errors.md). Roles: [`../roles.md`](../roles.md). Judge protocol: [`../judge-worker.md`](../judge-worker.md).

## Conventions

```json
// success
{ "success": true, "data": { } }
// error
{ "success": false, "error": { "code": "VALIDATION_ERROR", "message": "Invalid request", "details": [] } }
```

Status codes: 200 read/action · 201 created · 204 deleted · 400 malformed · 401 unauthenticated ·
403 forbidden · 404 not found · 409 conflict · 413 too large · 422 validation · 429 rate limit ·
500 internal · 503 dependent service unavailable.

Every endpoint validates input with Zod, authenticates when required, checks role, school and ownership,
selects fields explicitly and never trusts client-supplied role, school, score, verdict, attempt count,
timer or exam status.

## Authentication

Cookie-based (browser-first). Mutations need `x-dalaoqu-csrf: 1`.

```bash
# sign in (stores dq_session in cookies.txt)
curl -c cookies.txt -H 'content-type: application/json' -H 'x-dalaoqu-csrf: 1' \
  -d '{"identifier":"teacher@example.org","password":"…"}' https://host/api/v1/auth/login

curl -b cookies.txt https://host/api/v1/auth/me
```

Login response:

```json
{ "success": true, "data": { "role": "TEACHER", "mustChangePassword": false, "redirect": "/teacher" } }
```

## Typical teacher flow

```bash
H='-b cookies.txt -H content-type:application/json -H x-dalaoqu-csrf:1'

# 1. problem with tests (draft)
curl $H -d '{"title":"Sum","statement":"Print a+b","tests":[{"input":"2 3\n","expectedOutput":"5\n","isSample":true},{"input":"10 20\n","expectedOutput":"30\n"}],"referenceSolution":"a,b=map(int,input().split())\nprint(a+b)\n","referenceLanguage":"PYTHON"}' https://host/api/v1/problems
# 2. run the reference solution, poll, publish
curl $H -X POST https://host/api/v1/problems/$PID/test-reference-solution          # → {"jobId": "…"}
curl -b cookies.txt "https://host/api/v1/problems/$PID/test-reference-solution?jobId=$JOB"
curl $H -X POST https://host/api/v1/problems/$PID/publish
# 3. assessment, publish, room
curl $H -d '{"title":"Test 1","language":"PYTHON","durationMinutes":40,"attemptsPerProblem":3,"problems":[{"problemId":"'$PID'","position":1,"points":3}]}' https://host/api/v1/assessments
curl $H -X POST https://host/api/v1/assessments/$AID/publish
curl $H -d '{"assessmentId":"'$AID'"}' https://host/api/v1/rooms                     # → {"code":"DALA-482913", …}
curl $H -X POST https://host/api/v1/rooms/$RID/start
```

## Typical participant flow

```bash
P='-b p.txt -c p.txt -H content-type:application/json -H x-dalaoqu-csrf:1'
curl $P -d '{"displayName":"Aigerim"}' https://host/api/v1/rooms/DALA-482913/join   # → rejoinCode (shown once)
curl -b p.txt https://host/api/v1/exam/state          # poll every 2–3 s (also the heartbeat)
curl -b p.txt https://host/api/v1/exam/problems       # statements + samples only
curl $P -d '{"assessmentProblemId":"…","language":"PYTHON","source":"…","idempotencyKey":"9f1c2e7a5b"}' \
  https://host/api/v1/submissions/submit              # 201; retry with the same key → 200 duplicate
curl -b p.txt https://host/api/v1/submissions/$SID/status
curl -b p.txt https://host/api/v1/exam/result         # after the room ends
```

Submission rules enforced on the server: attempts are counted inside a transaction holding a row lock;
`ALREADY_SOLVED` after acceptance; `SUBMISSION_PENDING` while a previous submission is judged;
`ATTEMPT_LIMIT_REACHED` at the limit; infrastructure failures refund the attempt.

## Real-time

The MVP uses database-backed polling (`useApi(path, { pollMs })` on the client, 2–3 s for exams and
monitors). The timer endpoint returns `serverNow`, so clients only interpolate between polls. The polling
hook is the single integration point if WebSockets/SSE are added later.

## Running the API tests

```bash
npm run test       # unit tests (scoring, verdicts, timer, protocol, CSV, similarity, i18n parity)
npm run test:all   # unit + isolated end-to-end HTTP suite (own PostgreSQL, worker and server)
```
