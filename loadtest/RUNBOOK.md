# 밤샘 부하테스트 실행 지시서 (미니 PC)

> **사람이 자는 동안 에이전트(Claude 세션)가 혼자 따라 하는 순서**다. 중간에 사람에게 묻지 않는다. 막히면 그 단계를 건너뛰고 이유를 보고서에 적는다.
> 배경·합격 기준의 근거는 `loadtest/README.md`, 시나리오 설계는 로컬 계획서 `docs/plan/load-test-plan.md`.
> 미니 PC 접속 방법은 `minipc` 스킬. 에이전트는 **개발 PC에서 SSH로** 미니 PC에 명령을 보낸다.
> **k6는 개발 PC에서 돌린다.** 미니 PC의 부하테스트 백엔드(`127.0.0.1:18080`)를 SSH 터널로 개발 PC `127.0.0.1:18080`에 끌어와 쏜다(인터넷에 포트를 열지 않는다). 터널이 병목인지는 LT-00으로 먼저 재고, 부하 중에는 서버 처리 시간(`srv_ms`)과 `sshd_cpu`로 가린다.

## 미니 PC 사실 (2026-11-17 확인)

| 항목 | 값 |
|---|---|
| OS·자원 | **Windows**, 논리 CPU 4개, 메모리 7.9GB(도커만 켠 상태 여유 약 2.6GB) |
| 접속 | `ssh -p 22222 user@bbangho-server.duckdns.org` (Windows OpenSSH, 자주 끊김 → 명령마다 3번까지 재시도) |
| 셸 | 원격 명령은 **cmd**. bash가 필요하면 `"C:\Program Files\Git\bin\bash.exe"` |
| 저장소 클론 | `C:\Users\user\weathertalk` (브랜치 `claude/load-test-bf35bf`, 2026-11-17 클론). 미니 PC에서 `gradlew.bat bootJar` 빌드 확인(1분 10초) |
| 미리보기(데모) | `C:\Users\user\weathertalk-preview` (app.jar + compose, 프로젝트 `weathertalk-preview`, 포트 `127.0.0.1:8080`). 확인 당시 **꺼져 있음** |
| 다른 부하테스트 | 다른 프로젝트가 `C:\Users\user\loadtest`·컨테이너 `lt-*`·예약 작업 `lt-docker`를 쓴다. **건드리지 않는다** |
| 날씨톡톡 운영 서버 | `weathertalk-prod`(`C:\Users\User\weathertalk-prod`, caddy가 80·443 사용, prod 프로파일). 공개 API를 서비스 중이지만 **테스트 동안 내린다**(사용자 지시 2026-11-29: "테스트 할 때는 운영서버 내린다"). `stop`/`start`만 하고 데이터는 건드리지 않는다. main 푸시 때 배포 자동화('날씨톡톡 오케스트레이션' 세션)가 이 백엔드를 다시 띄우므로 테스트 전후로 그 세션에 알린다 |
| 정리된 것 | `lsp-prod`(다른 프로젝트) 컨테이너·볼륨은 2026-11-29 삭제 |
| 네트워크 | 미니 PC는 공인 IP를 직접 쓰고 개발 PC는 다른 네트워크다(같은 LAN 아님). 그래서 터널을 쓴다 |
| 개발 PC k6 | Docker의 `grafana/k6:2.3.0`. 컨테이너에서 `http://host.docker.internal:18080`으로 개발 PC의 터널 입구에 닿는 것 확인(2026-11-29) |
| 이미지 | 필요한 이미지 5개(postgis/postgis:16-3.4, redis:7.4, eclipse-temurin:21-jre, node:22-alpine, grafana/k6:2.3.0) **모두 있음**(2026-11-17). SSH에서는 `docker pull`이 안 되니 새 이미지가 필요하면 멈추고 보고서에 적는다 |

**사람이 미리 할 일 (개발 PC):** 밤새 **절전·잠자기에 들어가지 않게** 하고, **Docker Desktop을 켜 둔다**(k6가 개발 PC에서 돈다). 코드와 jar는 에이전트가 2절에서 미니 PC 클론을 최신으로 받고 직접 빌드한다.

## 0. 지켜야 할 것 (어기면 즉시 멈춘다)

1. **부하는 미니 PC의 부하테스트 백엔드(`weathertalk-loadtest`)에만** 준다. 개발 PC k6는 `http://host.docker.internal:18080`(터널)으로만, 미니 PC 안 대조 k6는 `http://backend:8080`으로만 쏜다. `ALLOW_REMOTE=1`을 쓰지 않는다. 미니 PC 방화벽·포트 공개를 바꾸지 않는다.
2. **데모·다른 프로젝트를 건드리지 않는다.** `weathertalk-preview`·`lt-*` 컨테이너를 멈추거나 지우거나 재시작하지 않는다. **`weathertalk-prod`(운영)는 4절에서 `stop`, 9절에서 `start`만** 한다. `down`·`rm`·볼륨 삭제는 하지 않는다. `C:\Users\user\loadtest`와 예약 작업 `lt-docker`를 쓰지 않는다. `down`은 **`-p weathertalk-loadtest`로만** 한다.
3. **외부 API를 부르지 않는다.** 기상청·에어코리아는 compose 안의 `mock`으로만 간다. 실제 키를 어디에도 넣지 않는다.
4. **다른 부하테스트와 겹치지 않는다.** 시작 전과 시나리오마다 `lt-*` 컨테이너가 떠 있으면 시작하지 않는다(이미 돌고 있으면 그 시나리오를 끝내고 멈춘다).
5. **데모가 켜져 있고 느려지면 멈춘다** (3절).
6. **'날씨톡톡 오케스트레이션' 세션에 알린다** (그 세션이 알림을 받은 동안 main 푸시·배포를 보류한다):
   - 운영을 내리기 직전: **"운영 내림, 부하테스트 시작, 배포 보류"**
   - 9절에서 운영 5개가 Up인 것을 확인한 뒤: **"운영 5개 Up 확인, 끝"**
   - 저장소 변수 `DEPLOY_FREEZE` 보류 스위치가 생겼으면(그 세션이 제안 중) 시작 때 `gh variable set DEPLOY_FREEZE -b true`, 끝나면 `gh variable set DEPLOY_FREEZE -b false`도 한다. 없으면 알림만 한다.
   - 중단·실패로 끝나도 9절과 끝 알림을 한다.
7. 코드·설정을 고치지 않는다. 커밋·푸시하지 않는다. 결과는 미니 PC `results\`와 개발 PC `loadtest/results/`에만 쓴다.

## 1. 실행 목록

| 순서 | ID | 시나리오 | SCENARIO / 조건 | 시간 | 회차 | 다음으로 가는 조건 |
|---|---|---|---|---|---|---|
| 0 | LT-00 | 터널 천장 재기 | `probe`, `PROBE_TPS`=50·100·200·300·400, **터널로 한 번 + 미니 PC 안에서 한 번** | 약 12분 | 1 | 천장 TPS를 정한다(5-1절). 50 TPS도 못 버티면 **전체를 미니 PC 안 k6로** 돌린다 |
| 1 | LT-01 | smoke | `smoke` | 1분 | 1 | 종료 코드 0 + check 100%. 아니면 **전체 중단** |
| 2 | LT-02 | load 20 TPS | `load` | 13분 | 2 | 기록하고 계속 |
| 3 | LT-03 | 느린 기상청 load | `load`, **DB 초기화 + 모의 서버 800ms** | 13분 | 2 | 계속 |
| 4 | LT-04 | spike 60 TPS | `spike` (모의 서버 0ms로 되돌린 뒤) | 5분 20초 | 2 | 계속 |
| 5 | LT-05 | stress ~200 TPS | `stress`, **DB 초기화** | 최대 21분 | 1 | 마지막 |

- 회차·시나리오 사이에 **2분** 쉰다. 같은 시나리오 2회의 홈 p95 차이가 10%를 넘으면 1회 더 돌린다.
- 예상 총 소요 약 2시간 30분. 8GB 기계라 stress 결과는 '이 기계에서의 한계'로 읽는다.

## 2. 사전 점검

아래에서 `SSH`는 `ssh -p 22222 user@bbangho-server.duckdns.org`, `W`는 `C:\Users\user\weathertalk\loadtest`.

먼저 클론을 최신으로 받고 백엔드를 빌드한다(2분 안팎):

```bash
SSH "cd /d C:\Users\user\weathertalk && git pull --ff-only && git log --oneline -1"
SSH "cd /d C:\Users\user\weathertalk\backend && gradlew.bat bootJar -x test --console=plain"      # BUILD SUCCESSFUL 이어야 한다
SSH "cd /d W && if not exist results mkdir results"
```

`git pull`이 충돌·실패하면(누가 클론에서 파일을 고친 것) 고치지 말고 보고서에 적고 끝낸다.

```bash
SSH "docker images --format {{.Repository}}:{{.Tag}}"     # node:22-alpine, grafana/k6:2.3.0 이 있어야 한다
SSH "docker ps --format {{.Names}}"                        # lt-* 가 있으면 0절 4번 → 중단
SSH "cd /d W && docker compose -f compose.minipc.yml config --quiet && echo CONFIG_OK"
```

- 파일·이미지가 없으면 '사람이 미리 할 일'이 안 된 것이다 → 보고서에 적고 끝낸다.
- 여유 메모리 확인: `SSH "powershell -NoProfile -Command [int]((Get-CimInstance Win32_OperatingSystem).FreePhysicalMemory/1KB)"` — **1500(MB) 미만이면 중단**.
- 실행 이름: `RUN=$(date +%Y%m%d-%H%M)`. 결과 파일 앞에 붙인다. 개발 PC에 `mkdir -p loadtest/results`.

## 3. 데모 감시

```bash
SSH "docker ps --filter name=weathertalk-preview-backend --format {{.Status}}"
```

- 비어 있으면 데모가 꺼져 있다 → 감시하지 않는다(보고서에 '데모 꺼짐' 기록).
- 떠 있으면 부하 중 1분마다 잰다(개발 PC에서 백그라운드로):
  ```bash
  while true; do t=$(SSH "curl -s -o NUL -w \"%{http_code} %{time_total}\" http://127.0.0.1:8080/api/v1/terms"); echo "$(date +%T) $t" >> loadtest/results/$RUN-demo.log; sleep 60; done
  ```
  응답 코드가 200이 아니거나 3초 이상인 줄이 **2번 연속**이면 돌던 k6를 멈추고(`docker stop weathertalk-loadtest-k6-run`) 9절로 간다.

## 4. 기동

처음 한 번만 — 운영 서버를 내린다. 떠 있던 컨테이너 이름을 보고서에 적는다:

```bash
SSH "docker ps --filter label=com.docker.compose.project=weathertalk-prod --format {{.Names}}"
SSH "docker compose -p weathertalk-prod stop"
```

```bash
SSH "cd /d W && docker compose -f compose.minipc.yml up -d postgres redis mock backend"
SSH "docker ps --format {{.Names}} | findstr weathertalk-loadtest"     # 4개가 weathertalk-loadtest-* 로 떠야 한다
```

기동 대기 (처음엔 동네 기준 데이터 3,564건 적재로 몇 분 걸린다. 최대 10분):

```bash
for i in $(seq 1 60); do SSH "curl -sf http://127.0.0.1:18081/actuator/health" && break; sleep 10; done
SSH "curl -s \"http://127.0.0.1:18090/counts\""      # 모의 서버 응답 확인
```

10분 안에 안 뜨면 `SSH "cd /d W && docker compose -f compose.minipc.yml logs --tail 80 backend"`를 보고서에 붙이고 9절로 간다.

**SSH 터널** (처음 한 번, 개발 PC에서 백그라운드로 끝까지 둔다. 끊기면 3초 뒤 다시 잇고 그 시각을 남긴다):

```bash
while true; do
  /c/Windows/System32/OpenSSH/ssh.exe -N -p 22222 -o ServerAliveInterval=15 -o ServerAliveCountMax=3 -o ExitOnForwardFailure=yes \
    -L 127.0.0.1:18080:127.0.0.1:18080 user@bbangho-server.duckdns.org
  echo "$(date +%T) 터널 끊김 → 다시 연결" >> loadtest/results/$RUN-tunnel.log; sleep 3
done
```

확인: `curl -s -o /dev/null -w "%{http_code}\n" http://127.0.0.1:18080/api/v1/terms` 가 `200`. 개발 PC 18080이 이미 쓰이고 있으면(`ExitOnForwardFailure`로 바로 끝남) 그 사실을 보고서에 적고 끝낸다.

## 5. 시나리오 한 회차

**자원 기록** (개발 PC에서 백그라운드로, 회차가 끝나면 끈다. 끊기면 다시 붙인다):

```bash
SSH "\"C:\Program Files\Git\bin\bash.exe\" C:/Users/user/weathertalk/loadtest/watch.sh http://127.0.0.1:18081 weathertalk-loadtest" > loadtest/results/$RUN-<ID>-<회차>-watch.log
```

**k6 (기본: 개발 PC에서 터널로)** — 저장소 루트에서:

```bash
MSYS_NO_PATHCONV=1 docker run --rm -v "$(pwd -W)/loadtest:/scripts" -e BASE_URL=http://host.docker.internal:18080 -e SCENARIO=<시나리오> \
  grafana/k6:2.3.0 run --summary-export /scripts/results/$RUN-<ID>-<회차>.json /scripts/weathertalk.js > loadtest/results/$RUN-<ID>-<회차>.txt 2>&1
echo "exit=$?" >> loadtest/results/$RUN-<ID>-<회차>.txt                                       # 0 합격 / 99 기준 미달 / 그 밖 오류
SSH "curl -s http://127.0.0.1:18090/counts" > loadtest/results/$RUN-<ID>-<회차>-mock.json
```

**k6 (미니 PC 안, 대조·천장 넘는 구간용)** — SSH가 끊겨도 돌도록 분리 실행:

```bash
SSH "cd /d W && docker compose -f compose.minipc.yml run -d --name weathertalk-loadtest-k6-run -e SCENARIO=<시나리오> -e PROBE_TPS=<TPS> k6 run --summary-export /results/$RUN-<ID>-<회차>-inside.json /scripts/weathertalk.js"
until [ "$(SSH "docker inspect -f {{.State.Status}} weathertalk-loadtest-k6-run")" = "exited" ]; do sleep 30; done
SSH "docker logs weathertalk-loadtest-k6-run" > loadtest/results/$RUN-<ID>-<회차>-inside.txt 2>&1
SSH "docker rm weathertalk-loadtest-k6-run"
scp -P 22222 "user@bbangho-server.duckdns.org:C:/Users/user/weathertalk/loadtest/results/$RUN-<ID>-<회차>-inside.json" loadtest/results/
```

- 터널 k6가 도는 동안 `$RUN-tunnel.log`에 끊김이 찍히면 그 회차는 **터널 끊김**으로 표시하고 1회 다시 돌린다.
- 종료 코드 **99**는 합격 기준 미달이다. 실패가 아니라 결과다 — 기록하고 다음으로 간다(LT-01만 예외: 중단).
- 로그에 `setup()` 실패(동네 목록·수도권 몫·로그인)가 있으면 그 메시지를 보고서에 적고 **전체 중단**.
- 시나리오를 시작하기 전마다 `lt-*` 컨테이너가 없는지 다시 본다.

## 5-1. LT-00 터널 천장 정하기

`PROBE_TPS`를 50 → 100 → 200 → 300 → 400 순서로, TPS마다 **터널 k6 1분 → 미니 PC 안 k6 1분**을 돌린다(`SCENARIO=probe`, 사이 30초 쉼). 같은 시간에 watch 로그를 남긴다.

TPS마다 표 한 줄:

| PROBE_TPS | 터널 p95 | 안 p95 | 차이 | 터널 오류율 | 터널 dropped | srv_ms 평균 | sshd_cpu 최대 |
|---|---|---|---|---|---|---|---|

- **기준 차이 B** = 50 TPS의 (터널 p95 − 안 p95). 네트워크 왕복만큼의 고정 비용이다.
- **천장** = 아래를 모두 만족하는 가장 높은 TPS:
  - 터널 오류율 < 1%, 터널 dropped 0
  - 차이 ≤ B + 50ms
  - `sshd_cpu` < 80%
- **판정 근거:** 차이가 커지는데 `srv_ms`가 그대로면 병목은 **터널**이다. `srv_ms`도 같이 커지면 **서버**다(이때는 천장이 아니라 서버 한계라고 적는다).
- 개발 PC의 `ssh.exe` CPU도 한 번 본다: `powershell -NoProfile -Command "Get-Process ssh | Select-Object Id,CPU"`를 1분 사이 두 번 찍어 차이를 적는다.

**천장에 따라 이후 실행 장소를 정한다:**

| 시나리오 | 최고 TPS | 천장 ≥ 최고 TPS | 천장 < 최고 TPS |
|---|---|---|---|
| LT-01~03 | 20 | 터널 k6 | 미니 PC 안 k6 |
| LT-04 spike | 60 | 터널 k6 | 미니 PC 안 k6 |
| LT-05 stress | 200 | 터널 k6 | 미니 PC 안 k6 (보고서에 "천장 X TPS라 안에서 실행" 기록) |

## 6. DB 초기화와 모의 서버 지연

DB 초기화 (LT-03, LT-05 전):

```bash
SSH "cd /d W && docker compose -f compose.minipc.yml down -v"
```

그다음 4절 기동을 다시 한다.

모의 서버 지연 바꾸기 (LT-03 전에 800, LT-03 끝나고 0):

```bash
SSH "cd /d W && set MOCK_DELAY_MS=800&& docker compose -f compose.minipc.yml up -d --force-recreate mock"
SSH "cd /d W && set MOCK_DELAY_MS=0&& docker compose -f compose.minipc.yml up -d --force-recreate mock"
```

(`set X=800&&`는 붙여 쓴다. 띄우면 값 끝에 공백이 들어간다.) 바꾼 뒤 `SSH "docker logs weathertalk-loadtest-mock-1"` 첫 줄에 `지연 800ms`가 보이는지 확인한다.

## 7. 순서 요약

```
2 점검 → 3 데모 감시 → 4 기동 + 터널
→ LT-00 터널 천장 (5-1) → 이후 실행 장소 결정
→ LT-01 ×1 (실패면 9)
→ LT-02 ×2
→ 6 DB 초기화 → 4 기동 → 모의 서버 800ms → LT-03 ×2 → 모의 서버 0ms
→ LT-04 ×2
→ 6 DB 초기화 → 4 기동 → LT-05 ×1
→ 9 정리 → 8 보고서
```

## 8. 보고서

개발 PC `loadtest/results/$RUN-report.md`에 쓴다. 숫자는 k6 JSON·watch 로그에서 그대로 옮긴다(추정하지 않는다).

1. **한 줄 결론**: 터널 천장 TPS, LT-02 합격 여부, 한계 TPS(LT-05), 먼저 무너진 자원.
2. **LT-00 표**(5-1절)와 천장, 시나리오별 실행 장소(터널 / 미니 PC 안).
3. **표** (시나리오·회차마다 한 줄):

   | 시나리오 | 회차 | 실행 장소 | 실제 TPS | DB TPS(평균) | 오류율 | 홈 p95 / p99 | 조회 p95 | 쓰기 p95 | srv_ms 평균 | Hikari pending 최대 | Postgres CPU 최대 | sshd_cpu 최대 | dropped | 판정 |
   |---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|

   - 실제 TPS = JSON `metrics.http_reqs.rate`. DB TPS·srv_ms·sshd_cpu = watch 로그(부하 유지 구간만). 홈 = `http_req_duration{kind:home}`.
   - 터널 실행인데 k6 지연이 `srv_ms`보다 크게 벌어진 회차는 메모에 "터널 영향 의심"이라고 적는다.
   - 판정: 합격 / 불합격(어긴 기준) / 중단(이유).
4. **터널 끊김**: `$RUN-tunnel.log` 줄 수와 다시 돌린 회차.
5. **LT-03**: 홈 p99, `home 섹션 실패 없음` check 비율, 모의 서버 호출 수.
6. **LT-04**: 몰림 뒤 p95가 몰림 전 수준으로 돌아오기까지 걸린 시간(대략).
7. **LT-05**: 오류율 1% 또는 홈 p99 2초를 처음 넘은 단계(TPS)와 그때 Hikari pending·Postgres CPU·JVM 스레드.
8. **데모·운영 서버**: 데모 꺼짐 / 경고 수, 운영을 내린 시각·다시 켠 시각, 모두 `Up`인지.
9. **건너뛰거나 중단한 단계와 이유.**
10. **백엔드 경고**: `SSH "cd /d W && docker compose -f compose.minipc.yml logs backend"`에서 ERROR·WARN 상위 5종.

## 9. 정리 (항상, 중단했을 때도)

```bash
SSH "docker rm -f weathertalk-loadtest-k6-run"                        # 남아 있으면
SSH "cd /d W && docker compose -f compose.minipc.yml down -v"
SSH "docker compose -p weathertalk-prod start"                         # 운영 서버를 다시 켠다
SSH "docker ps --filter label=com.docker.compose.project=weathertalk-prod --format \"{{.Names}} {{.Status}}\""   # 4절에서 적은 컨테이너가 모두 Up 이어야 한다
SSH "docker ps -a --format \"{{.Names}} {{.Status}}\""                  # weathertalk-preview·lt-* 상태가 시작 때와 같은지 보고서에 적는다
```

운영이 5분 안에 모두 `Up`이 되지 않으면 `SSH "docker compose -p weathertalk-prod logs --tail 50"`을 보고서 **맨 위**에 붙이고 오케스트레이션 세션에 알린다.

개발 PC의 백그라운드 작업(터널 루프·watch·데모 감시)을 모두 끈다. 결과 파일은 지우지 않는다.
