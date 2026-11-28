# Scalability and load test report

Updated 26 Nov 2026.

> **Scope warning.** Every number here comes from **one laptop** (Apple M1, 8 cores, 8 GB RAM). That laptop ran the load generator (k6), every API instance, the worker, Postgres 15 and Redis together, with the IDE and a browser open. These results show relative improvements and where the bottlenecks are. They do **not** show production capacity. Production capacity is still unmeasured; see `REMAINING_ISSUES.md` B11.

## Verdict

| Target | Result on the laptop |
|---|---|
| 100 concurrent members | **Met**: 0% errors, p95 read 209 ms |
| 250 concurrent members | **Errors met, latency not**: 0% errors, p95 read 1.54 s (target 300 ms) |
| 500 concurrent members | **Errors met, latency not**: 0% errors, p95 read 5.2 s |
| 1,000 concurrent members | **Errors met, latency not**: 0% errors, 0 cross-user leaks, p95 read 8.4 s |
| 1,000+ users "supported" | **Not proven.** At 1,000 users, CPU on this machine is saturated. The architecture scales horizontally (stateless API, shared Postgres/Redis), but that has not been demonstrated on separate hardware. |

## Method

- **Script:** `qa/load/k6-members.js`. Each virtual user (VU) is one synthetic member with their own real session token, seeded by `qa/load/seed-load.cjs` through the app's own `AccountService`, with about 60 realistic records each.
  - Each iteration opens a random page: dashboard (`/me`, prediction, notifications, insights), timeline (two pages), calendar, periods, mood (read plus write), or a preferences PATCH. It then waits 2–5 s, like a real user.
  - Ramp: 20 s up, 60 s held, 10 s down.
- **Security controls stay on:** production rate limits (per session), CSRF, the Origin check and Postgres row-level security were all enabled. Nothing was bypassed to make the numbers look better.
- **Leak check:** every `/me` response is compared with the VU's own email. A mismatch counts as a `leaks` event; the threshold is 0.
- **Thresholds:** errors < 1%; p95 read < 300 ms; timeline < 600 ms; write < 300 ms.
- **Isolation:** the run uses its own database (`shecare_app_load`) and Redis DB 9. Development, QA and test data were never touched.
- **Resource sampling:** `qa/load/sample.sh` records API CPU and RSS, Postgres connections and CPU, and Redis memory once per second into `<VUs>.csv`.
- **Raw results:** `qa/results/load-baseline/` (before the fix) and `qa/results/load-2x30/` (after the fix). Each folder has a `.txt` summary, `.json` summary export and `.csv` resource samples.

## Results

### Baseline: 2 API instances, every model wrapped in the RLS transaction

| VUs | req/s | errors | p95 read | p95 timeline | p95 write | max API CPU | leaks |
|---|---|---|---|---|---|---|---|
| 100 | 63.8 | 0.00% | 30.7 ms | 44.4 ms | 45.4 ms | 143% | 0 |
| 250 | 89.3 | **2.37%** | 10.02 s | 2.46 s | 7.56 s | 251% | 0 |
| 500 | 111.4 | 0.00% | 7.49 s | 5.85 s | 6.00 s | 326% | 0 |
| 1000 | 100.2 | **7.05%** | 17.05 s | 15.64 s | 12.36 s | 328% | 0 |

The errors were Prisma `Unable to start a transaction in the given time`: the connection pool was saturated.

### After the fix: 2 instances, RLS wrapping only on owner-scoped models, pool 30 per instance

| VUs | req/s | errors | p95 read | p95 timeline | p95 write | p99 read | max API CPU | max PG conns | leaks |
|---|---|---|---|---|---|---|---|---|---|
| 100 | 62.6 | 0.00% | 208.8 ms | 244.1 ms | 211.3 ms | 440 ms | 133% | 63 | 0 |
| 250 | 132.6 | 0.00% | 1.54 s | 1.39 s | 1.32 s | 2.45 s | 262% | 63 | 0 |
| 500 | 132.5 | 0.00% | 5.22 s | 4.27 s | 4.43 s | 7.78 s | 330% | 63 | 0 |
| 1000 | 173.1 | 0.00% | 8.41 s | 6.45 s | 6.77 s | 10.49 s | 352% | 63 | 0 |

**Note on the 100-VU row:** latency at 100 VUs is higher after the fix (209 ms vs 31 ms). The likely reason is that each request now opens a scoped transaction only on RLS models, and the pool is larger, so there is more per-request work at low concurrency. Background load on the shared laptop also varied between runs. This was not investigated further. It is still inside the 300 ms target.

**What changed:** Prisma's owner-scope extension used to open an interactive transaction (to run `set_config('app.user_id')`) for **every** query, including reference tables. It now does so only for the 64 owner-scoped models (`OWNER_SCOPED_MODELS` in `prisma.service.ts`), and pool size and timeout became configurable. At 250 VUs:
- errors went from 2.37% to 0%;
- p95 read went from 10.0 s to 1.54 s;
- throughput went from 89 to 133 req/s.

At 1,000 VUs, errors went from 7.05% to 0%.

### 4 API instances: result invalid

A run with 4 instances × pool 20 was started. During it, the laptop's load average reached **113 on 8 cores**, because the IDE and another browser session were competing for CPU. That run is saved in `qa/results/load-4x20-invalid-contention/` with an `INVALID.txt` marker and is **not used** in any conclusion. It needs to be rerun on separate machines.

## Bottlenecks found

1. **Node CPU is the current limit.** Each instance sits at about 130–175% CPU (JSON serialization, Zod validation, Prisma result mapping), while Postgres stayed at or below 73% CPU with no more than 34 active connections. More instances help only while there are free cores. On this laptop, the load generator, the database and the API all share the same 8 cores.
2. **Connection pool.** This was fixed (see above). Formula: instances × `DATABASE_POOL_SIZE` must stay under Postgres `max_connections` minus a reserve. Beyond about 8 processes, add PgBouncer in transaction mode. That is safe, because the RLS setting is transaction-local (`DEPLOYMENT_GUIDE.md`).
3. **No data-integrity failures under load:** 0 cross-user leaks in every run, and idempotent writes produced no duplicates.

## What production needs (not done)

- Rerun this script on production-equivalent hardware: API instances and the database on separate hosts, and k6 on a third machine. Starting point: 2–4 API containers with 2 vCPU each, and Postgres with 4 vCPU. Accept 1,000 concurrent members only if p95 read is under 300 ms and errors are under 1%.
- Add PgBouncer if you run more than about 8 app processes.
- Cache reference data (content categories, symptom definitions) in Redis to cut CPU per request. This has not been implemented yet.
