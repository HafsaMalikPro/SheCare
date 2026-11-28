#!/usr/bin/env bash
# Serves the PRODUCTION web build (.next.nosync, built with API_INTERNAL_URL=http://localhost:4300) on :3300, detached.
# A production server reads only the .nosync build output, so iCloud eviction of source files cannot stall it.
set -euo pipefail
cd "$(dirname "$0")/.." && source qa/env.sh && unset PORT NODE_ENV
# Stop the previous SheCare web server on :3300. A production server shows up as "next-server", so match by port,
# and only stop it if it runs from this repository's frontend folder (never another project's server).
for pid in $(lsof -tiTCP:3300 -sTCP:LISTEN 2>/dev/null); do
  [[ "$(lsof -a -p "$pid" -d cwd -Fn 2>/dev/null | sed -n 's/^n//p')" == "$PWD/shecare-frontend" ]] && kill "$pid"
done
sleep 1
(cd shecare-frontend && NEXT_TELEMETRY_DISABLED=1 nohup ./node_modules/.bin/next start -p 3300 > ../qa/logs/web.log 2>&1 &)
for i in $(seq 1 60); do curl -sf -o /dev/null localhost:3300/login && break; sleep 1; done
curl -s -o /dev/null -w "web %{http_code}\n" localhost:3300/login
