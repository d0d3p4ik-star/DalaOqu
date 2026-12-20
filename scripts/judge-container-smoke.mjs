// End-to-end check of a running Judge Worker container (used by CI).
//   JUDGE_WORKER_SECRET=… node scripts/judge-container-smoke.mjs http://127.0.0.1:3000
// Exits non-zero on any failure. Never prints the secret.
import { createHmac } from "node:crypto";

const base = (process.argv[2] ?? "http://127.0.0.1:3000").replace(/\/$/, "");
const secret = process.env.JUDGE_WORKER_SECRET ?? "";
const expectSeparateUsers = process.env.EXPECT_SEPARATE_USERS !== "0";
let failed = 0;
const ok = (name, cond, extra = "") => {
  console.log(`${cond ? "PASS" : "FAIL"}  ${name}${extra ? "  — " + extra : ""}`);
  if (!cond) {
    failed++;
    if (process.env.GITHUB_ACTIONS) console.log(`::error title=judge smoke (${base})::${name} — ${String(extra).replace(/[\r\n]+/g, " ").slice(0, 300)}`);
  }
};

async function signed(method, path, body = "") {
  const ts = String(Date.now());
  const sig = createHmac("sha256", secret).update(`${method}\n${path}\n${ts}\n${body}`).digest("hex");
  const r = await fetch(base + path, {
    method,
    headers: { "content-type": "application/json", "x-dala-timestamp": ts, "x-dala-signature": sig },
    body: method === "GET" ? undefined : body,
  });
  return { status: r.status, json: await r.json().catch(() => null) };
}

async function run(name, language, source, input = "") {
  const jobId = `smoke-${name}-${Date.now()}`;
  const req = JSON.stringify({ jobId, language, source, tests: [{ id: "t1", input }], timeLimitMs: 2000, memoryLimitMb: 256 });
  const s = await signed("POST", "/internal/v1/jobs", req);
  if (s.status !== 202) return { error: `submit ${s.status}` };
  for (let i = 0; i < 120; i++) {
    await new Promise((r) => setTimeout(r, 500));
    const g = await signed("GET", `/internal/v1/jobs/${jobId}`);
    if (g.json && ["done", "failed", "cancelled"].includes(g.json.state)) return g.json;
  }
  return { error: "timeout" };
}

const health = await (await fetch(base + "/health")).json();
ok("health ok", health.status === "ok", JSON.stringify(health));
ok("container sandbox mode", health.sandbox === "container");
const unsigned = await fetch(base + "/internal/v1/jobs", { method: "POST", body: "{}" });
ok("unsigned request rejected", unsigned.status === 401, String(unsigned.status));

let r = await run("py", "PYTHON", "a,b=map(int,input().split())\nprint(a+b)\n", "2 3\n");
ok("python runs", r.tests?.[0]?.status === "OK" && r.tests[0].stdout.trim() === "5", JSON.stringify(r.tests?.[0] ?? r).slice(0, 160));
r = await run("pyce", "PYTHON", "print(\n");
ok("python syntax error = compile error", r.compile && r.compile.ok === false);
r = await run("cpp", "CPP", "#include <iostream>\nint main(){long long a,b;std::cin>>a>>b;std::cout<<a+b<<'\\n';}\n", "40 2\n");
ok("c++ compiles and runs", r.compile?.ok === true && r.tests?.[0]?.stdout.trim() === "42", JSON.stringify(r.compile ?? r).slice(0, 200));
r = await run("cppce", "CPP", "int main( { }\n");
ok("c++ compile error reported", r.compile?.ok === false);
r = await run("tle", "PYTHON", "while True: pass\n");
ok("infinite loop = time limit", r.tests?.[0]?.status === "TIME_LIMIT", r.tests?.[0]?.status);
r = await run("re", "PYTHON", "raise SystemExit(3)\n");
ok("non-zero exit = runtime error", r.tests?.[0]?.status === "RUNTIME_ERROR", r.tests?.[0]?.status);
// judged code must not be able to read the supervisor's environment (the secret)
r = await run("env", "PYTHON", "try:\n    open('/proc/1/environ','rb').read()\n    print('READABLE')\nexcept Exception as e:\n    print('DENIED')\n");
const envOut = r.tests?.[0]?.stdout.trim();
if (expectSeparateUsers) ok("judged code cannot read worker environment", envOut === "DENIED", envOut);
else console.log(`INFO  worker environment readable by judged code: ${envOut}`);
r = await run("whoami", "PYTHON", "import os\nprint(os.getuid())\n");
const uid = Number(r.tests?.[0]?.stdout.trim());
if (expectSeparateUsers) ok("judged code runs as unprivileged uid", uid >= 20000, String(uid));
else console.log(`INFO  judged code uid: ${uid}`);

// background processes must not outlive their job
r = await run("orphan", "PYTHON", "import os, time\nif os.fork() == 0:\n    os.setsid()\n    time.sleep(120)\n    os._exit(0)\nprint('parent done')\n");
ok("job with a background child finishes normally", r.tests?.[0]?.status === "OK", r.tests?.[0]?.status);
r = await run("survivors", "PYTHON", `
import os
def ppid(p):
    return int([l for l in open(f'/proc/{p}/status') if l.startswith('PPid:')][0].split()[1])
mine = set(); p = os.getpid()
while p > 1:
    mine.add(p); p = ppid(p)
n = 0; found = []
for pid in os.listdir('/proc'):
    if not pid.isdigit() or int(pid) in mine: continue
    try:
        st = open(f'/proc/{pid}/status').read()
        uid = int([l for l in st.splitlines() if l.startswith('Uid:')][0].split()[1])
        if uid >= 20000:
            n += 1
            found.append([l for l in st.splitlines() if l.startswith('State:')][0].split()[1] + ':' + open(f'/proc/{pid}/comm').read().strip())
    except Exception: pass
print(n, ' '.join(found))`);
if (expectSeparateUsers) ok("no sandbox processes survive previous jobs", r.tests?.[0]?.stdout.trim() === "0", r.tests?.[0]?.stdout.trim() ?? JSON.stringify(r).slice(0, 200));
r = await run("after", "PYTHON", "print('fine')\n");
ok("next job runs normally", r.tests?.[0]?.stdout.trim() === "fine");

console.log(failed ? `\n${failed} check(s) failed` : "\nall checks passed");
process.exit(failed ? 1 : 0);
