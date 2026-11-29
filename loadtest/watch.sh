#!/usr/bin/env bash
# 부하 중 5초마다 서버 자원을 한 줄씩 찍는다. 다른 터미널에서 k6와 함께 돌린다.
# 쓰는 법: bash loadtest/watch.sh [관리 포트 주소] [compose 프로젝트 이름]  > loadtest/results/watch-<시나리오>.log
# db_tps  = Postgres weathertalk DB의 커밋+롤백 수 증가분 / 지난 측정 뒤 지난 초. API TPS(k6 http_reqs)와 나란히 본다.
# srv_ms  = 지난 측정 뒤 서버가 처리한 요청의 평균 처리 시간(ms, Spring http.server.requests). 네트워크·터널 시간은 빠진다.
#           k6 지연은 늘었는데 srv_ms가 그대로면 병목은 서버가 아니라 네트워크·터널이다.
# sshd_cpu = 미니 PC sshd 프로세스들의 CPU(코어 1개 = 100%). SSH 터널로 쏠 때 100% 근처면 터널이 한계다(Windows에서만).
MGMT=${1:-http://localhost:18081}
PROJECT=${2:-weathertalk-loadtest}
metric() { curl -s "$MGMT/actuator/metrics/$1" | sed -n 's/.*"value":\([0-9.E+-]*\).*/\1/p' | head -1; }
stat_of() { echo "$1" | sed -n "s/.*\"statistic\":\"$2\",\"value\":\([0-9.E+-]*\).*/\1/p"; }
psql_q() { docker exec "$PROJECT-postgres-1" psql -U weathertalk -tAc "$1" 2>/dev/null; }
sshd_cpu_s() { powershell -NoProfile -Command "(Get-Process sshd -ErrorAction SilentlyContinue | Measure-Object CPU -Sum).Sum" 2>/dev/null | tr -d '\r'; }
prev_xact=""; prev_t=""; prev_cnt=""; prev_tot=""; prev_ssh=""
while true; do
  now=$(date +%s)
  xact=$(psql_q "select xact_commit + xact_rollback from pg_stat_database where datname = 'weathertalk'")
  req=$(curl -s "$MGMT/actuator/metrics/http.server.requests")
  cnt=$(stat_of "$req" COUNT); tot=$(stat_of "$req" TOTAL_TIME)
  ssh=$(sshd_cpu_s)
  db_tps="-"; srv_ms="-"; sshd_cpu="-"
  if [ -n "$prev_t" ] && [ "$now" -gt "$prev_t" ]; then
    dt=$((now - prev_t))
    [ -n "$xact" ] && [ -n "$prev_xact" ] && db_tps=$(( (xact - prev_xact) / dt ))
    [ -n "$cnt" ] && [ -n "$prev_cnt" ] && srv_ms=$(awk -v c="$cnt" -v pc="$prev_cnt" -v t="$tot" -v pt="$prev_tot" 'BEGIN { d = c - pc; if (d > 0) printf "%.1f", (t - pt) * 1000 / d; else print "-" }')
    [ -n "$ssh" ] && [ -n "$prev_ssh" ] && sshd_cpu=$(awk -v s="$ssh" -v ps="$prev_ssh" -v dt="$dt" 'BEGIN { printf "%.0f%%", (s - ps) * 100 / dt }')
  fi
  prev_xact=$xact; prev_t=$now; prev_cnt=$cnt; prev_tot=$tot; prev_ssh=$ssh
  echo "== $(date +%T) db_tps=$db_tps srv_ms=$srv_ms sshd_cpu=$sshd_cpu hikari active=$(metric hikaricp.connections.active) pending=$(metric hikaricp.connections.pending)" \
    "jvm.threads=$(metric jvm.threads.live) heap=$(metric jvm.memory.used)" \
    "pg_conn=$(psql_q 'select count(*) from pg_stat_activity')" \
    "redis_ops=$(docker exec "$PROJECT-redis-1" redis-cli info stats 2>/dev/null | sed -n 's/instantaneous_ops_per_sec:\([0-9]*\).*/\1/p')"
  docker stats --no-stream --format '   {{.Name}} cpu={{.CPUPerc}} mem={{.MemUsage}}' | grep -E "^ +$PROJECT-"
  sleep 5
done
