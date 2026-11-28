#!/usr/bin/env bash
# Samples API/worker CPU and RSS, PostgreSQL connections, Redis memory/ops and queue backlog every 2 s → CSV on stdout.
DB=postgresql://shecare:shecare_local_dev@localhost:5432/shecare_app_load
echo "time,api_cpu_pct,api_rss_mb,worker_cpu_pct,pg_conns,pg_active,redis_mb,redis_ops_per_s,predictions_waiting,pg_cpu_pct"
while true; do
  api=$(ps -axo pcpu,rss,command | grep "SHECARE_LOAD_API" | grep -v grep | awk '{c+=$1; r+=$2} END {printf "%.0f,%.0f", c, r/1024}')
  wk=$(ps -axo pcpu,command | grep "SHECARE_LOAD_WORKER" | grep -v grep | awk '{c+=$1} END {printf "%.0f", c}')
  pg=$(psql "$DB" -At -c "select count(*), count(*) filter (where state='active') from pg_stat_activity where datname='shecare_app_load'" | tr '|' ',')
  rmem=$(redis-cli info memory | awk -F: '/^used_memory:/{printf "%.1f", $2/1048576}')
  rops=$(redis-cli info stats | awk -F: '/^instantaneous_ops_per_sec:/{gsub("\r",""); print $2}')
  q=$(redis-cli -n 9 llen bull:predictions:wait 2>/dev/null)
  pgc=$(ps -axo pcpu,command | grep -E "postgres: shecare shecare_app_load" | grep -v grep | awk "{c+=\$1} END {printf \"%.0f\", c}")
  echo "$(date +%H:%M:%S),$api,${wk:-0},$pg,$rmem,$rops,${q:-0},${pgc:-0}"
  sleep 2
done
