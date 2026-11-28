#!/usr/bin/env bash
# Runs the member scenario at each concurrency level with resource sampling. Results: qa/results/load/<vus>.{json,csv,txt}
set -uo pipefail
cd "$(dirname "$0")" && mkdir -p ../results/load
for v in ${LEVELS:-100 250 500 1000}; do
  ./sample.sh > ../results/load/$v.csv & SP=$!
  k6 run -e VUS=$v -e API_URLS=${API_URLS:-http://localhost:4401,http://localhost:4402} --summary-export ../results/load/$v.json k6-members.js > ../results/load/$v.txt 2>&1
  echo "level $v exit $?" >> ../results/load/levels.log
  kill $SP; sleep 15
done
echo done >> ../results/load/levels.log
