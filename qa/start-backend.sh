#!/usr/bin/env bash
# Builds once, then starts the QA API and worker (NODE_ENV=development) from that build, in the background.
# No watch mode: a watcher deletes dist/ while rebuilding, which races the worker. Logs in qa/logs/.
set -euo pipefail
cd "$(dirname "$0")/.." && source qa/env.sh && mkdir -p qa/logs
pkill -f "shecare-backend/dist.nosync/main" || true; pkill -f "shecare-backend/dist.nosync/worker" || true; sleep 1
(cd shecare-backend && ./node_modules/.bin/nest build)
nohup node "$PWD/shecare-backend/dist.nosync/main.js" > qa/logs/api.log 2>&1 &
for i in $(seq 1 120); do curl -sf localhost:4300/health/ready >/dev/null && break; sleep 1; done
nohup node "$PWD/shecare-backend/dist.nosync/worker.js" > qa/logs/worker.log 2>&1 &
for i in $(seq 1 60); do grep -q "worker started" qa/logs/worker.log 2>/dev/null && break; sleep 1; done
curl -s localhost:4300/health/ready; echo; grep -o "SheCare worker started" qa/logs/worker.log
