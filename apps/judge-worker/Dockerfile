# DalaOqu Judge Worker — executes untrusted C++ / Python code.
# Build from the repository root:
#   docker build -f apps/judge-worker/Dockerfile -t dalaoqu-judge .
#
# Isolation model (see docs/judge-worker.md):
#  - the container runs with a read-only root filesystem, all capabilities dropped
#    except the few the supervisor needs (CHOWN, DAC_OVERRIDE, FOWNER, SETUID, SETGID, KILL),
#    no-new-privileges, pids/memory/cpu limits and a tmpfs work directory;
#  - each concurrent job slot runs as its own unprivileged UID (20000+slot) in a private
#    0700 directory with kernel rlimits (CPU time, address space, processes, file size);
#  - judged programs receive a minimal environment and cannot read the supervisor's
#    environment (JUDGE_WORKER_SECRET) or other jobs' files.

# ── build: bundle the worker (and the shared protocol package) into one file ──
FROM node:22-bookworm-slim AS build
WORKDIR /src
RUN npm init -y >/dev/null && npm install --no-audit --no-fund esbuild@0.25 zod@4.1 >/dev/null
COPY packages/shared/src ./packages/shared/src
COPY apps/judge-worker/src ./apps/judge-worker/src
RUN npx esbuild apps/judge-worker/src/server.ts --bundle --platform=node --target=node22 \
      --alias:@dalaoqu/shared=./packages/shared/src/index.ts --outfile=/out/server.js

# ── runtime ──
FROM node:22-bookworm-slim
RUN apt-get update \
 && apt-get install -y --no-install-recommends g++ python3 time util-linux ca-certificates tini \
 && rm -rf /var/lib/apt/lists/* \
 && for i in $(seq 0 15); do \
      groupadd -g $((20000 + i)) sbx$i && useradd -u $((20000 + i)) -g $((20000 + i)) -M -s /usr/sbin/nologin sbx$i; \
    done
WORKDIR /app
COPY --from=build /out/server.js /app/server.js
# Safety net for hosts that run `npm start` instead of the image CMD
# (e.g. a PaaS Start Command auto-filled for Node repositories).
RUN printf '%s\n' '{"name":"dalaoqu-judge-worker","private":true,"scripts":{"start":"tini -s -- node /app/server.js"}}' > /app/package.json
# PaaS hosts route to PORT (EthioDeploy: 3000). docker-compose sets PORT=4100 itself.
ENV NODE_ENV=production \
    PORT=3000 \
    JUDGE_CONCURRENCY=2 \
    JUDGE_WORK_DIR=/tmp/judge \
    JUDGE_GPP_PATH=/usr/bin/g++ \
    JUDGE_PYTHON_PATH=/usr/bin/python3 \
    JUDGE_SANDBOX_UID_BASE=20000
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||3000)+'/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
# The supervisor runs as root inside the container ONLY to switch judged programs to
# unprivileged UIDs; docker-compose drops every other capability.
# tini reaps orphaned processes of judged programs (Node as PID 1 would leave zombies
# that count against the sandbox process limit); -s also works when not PID 1.
ENTRYPOINT ["/usr/bin/tini", "-s", "--"]
CMD ["node", "/app/server.js"]
