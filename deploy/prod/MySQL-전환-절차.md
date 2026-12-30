# 운영 DB MySQL 전환 절차 (미니 PC)

운영 백엔드의 DB를 PostgreSQL에서 MySQL 8.4로 바꾼다.
운영 데이터는 옮기지 않고 버린다. MySQL은 빈 DB에서 Flyway V1(기준선, PG 시절 V1~V21과 같은 스키마)로 시작한다.
- 옮기지 않는 이유: 운영 이용자는 0명이고 운영자 계정(관리자) 하나만 있다(2026-12-30). 이 계정은 6단계에서 다시 가입하고 관리자로 지정한다.
- PG 데이터는 1단계 마지막 백업과 `pgdata` 볼륨으로 남겨 되돌릴 때 쓴다(7단계).

사용자가 직접 실행한다. 명령은 미니 PC에 SSH로 들어가 `cmd`에서 친다.

```
/c/WINDOWS/System32/OpenSSH/ssh.exe -p 22222 user@bbangho-server.duckdns.org
cd /d C:\Users\user\weathertalk-prod
```

- `dc.bat`은 결과를 화면이 아니라 `compose.log`에 쓴다. `dc.bat ...` 뒤에는 늘 `type compose.log`로 `EXIT=0`을 본다.
- 운영 공개 주소: `https://weather-talk.shop`(앱·약관). 배포 스크립트의 상태 확인은 아직 `https://bbangho-server.duckdns.org`를 본다. 둘 다 같은 Caddy로 간다.

## 0. 사전 점검 (전환 당일 전에)

1. MySQL 전환 PR(`feat/mysql-dev-sync` → `dev`)이 dev에 병합됐고 dev CI가 녹색인지 본다. main에는 아직 올리지 않는다(5단계).
2. 지금 운영에 다른 이용자가 없는지 본다. 결과가 운영자 한 줄이어야 한다. 여러 줄이면 멈추고 공지부터 한다.
   ```
   docker exec weathertalk-prod-postgres-1 sh -c "psql -U weathertalk weathertalk -c \"SELECT m.status, m.role, a.provider FROM member_member m LEFT JOIN member_login_account a ON a.member_id = m.id\""
   ```
   여기 나온 `provider`(예: `KAKAO`)를 적어 둔다. 6단계에서 같은 방법으로 다시 가입한다.
3. **운영 compose가 저장소의 PG판 사본과 같은지 본다.** 저장소 사본은 2026-12-20에 가져온 것이다(커밋 `fdfebcd`). 그 뒤 운영에서 손으로 바꾼 곳이 있으면 3단계에서 통째로 덮어써 사라진다. 개발 PC(저장소 루트, Git Bash)에서 친다.
   ```
   /c/WINDOWS/System32/OpenSSH/scp.exe -P 22222 user@bbangho-server.duckdns.org:C:/Users/user/weathertalk-prod/compose.yaml /tmp/prod-compose.yaml
   git show fdfebcd:deploy/prod/compose.yaml | diff - /tmp/prod-compose.yaml
   ```
   출력이 없으면 같다. 차이가 있으면 그 차이를 `deploy/prod/compose.yaml`(MySQL판)에도 넣은 뒤 진행한다. postgres 서비스에 대한 차이는 mysql 서비스에 맞게 옮긴다. 끝나면 `rm /tmp/prod-compose.yaml`.
   - `Caddyfile`은 이 절차에서 올리지 않는다. 저장소 `Caddyfile`은 12-20 사본이라 `weather-talk.shop` 설정이 빠져 있을 수 있다. 운영 파일을 그대로 둔다.
4. 미니 PC 디스크 여유를 본다(MySQL 이미지·볼륨 몇 GB): `dir C:\`
5. MySQL 이미지를 미리 받아 둔다(서비스에 영향 없음): `docker pull mysql:8.4`
6. 매일 백업 예약 작업이 이 폴더의 `backup.ps1`을 부르는지 본다. 3단계에서 파일을 바꾸면 예약 작업도 MySQL판을 쓴다.
   `schtasks /query /tn WeatherTalk-Daily-Backup-14d /v /fo list | findstr /i "Task To Run"`

## 1. 서비스 내림과 마지막 PG 백업

글쓰기가 멈추도록 백엔드부터 내리고, PG가 살아 있을 때 마지막 백업을 뜬다.

```
dc.bat --profile prod stop backend
type compose.log
powershell -NoProfile -ExecutionPolicy Bypass -File backup.ps1
```

- `Backup completed: <시각> (<n> attached images)`가 나와야 한다.
- 이 백업 폴더에 `database.dump.dpapi`(pg_dump custom 형식, 이 PC·이 Windows 계정의 DPAPI로 암호화)와 사진이 들어 있다.
- 이 백업을 14일 자동 정리 대상 밖으로 옮긴다. 새 `backup.ps1`도 `weathertalk-backups\backup-*`를 14일 뒤 지운다.

```
mkdir C:\Users\user\weathertalk-pg-final
move C:\Users\user\weathertalk-backups\backup-<방금 시각> C:\Users\user\weathertalk-pg-final\
```

그다음 PG를 내린다(컨테이너와 `pgdata` 볼륨은 지우지 않는다).

```
dc.bat --profile prod stop postgres
type compose.log
```

## 2. 되돌리기용 사본

```
copy /y compose.yaml compose.pg.yaml
copy /y app.jar app-pg.jar
copy /y backup.ps1 backup.pg.ps1
```

`app-prev.jar`는 다음 배포 때 덮어쓰이므로 PG판 jar는 `app-pg.jar`로 따로 둔다.

## 3. compose·백업 스크립트 교체

개발 PC(저장소 루트)에서 올린다.

```
/c/WINDOWS/System32/OpenSSH/scp.exe -P 22222 deploy/prod/compose.yaml deploy/prod/backup.ps1 user@bbangho-server.duckdns.org:C:/Users/user/weathertalk-prod/
```

0단계 3에서 차이를 옮긴 `compose.yaml`을 올리는 것이다.
미니 PC `.env`에 새 키 `DB_ROOT_PASSWORD`를 더한다(MySQL root 비밀번호, 백엔드는 쓰지 않는다).
값은 화면에 찍지 말고 메모장으로 넣는다. 키 목록은 `deploy/prod/.env.example`과 같아야 한다.

```
notepad .env
```

문법을 확인한다(설정 전체를 출력하지 않는 `-q`).

```
dc.bat --profile prod config -q
type compose.log
```

`EXIT=0`이 아니면 여기서 멈추고 2단계 사본으로 되돌린다.

## 4. MySQL 기동

```
dc.bat --profile prod up -d mysql
type compose.log
docker inspect -f "{{.State.Health.Status}}" weathertalk-prod-mysql-1
```

첫 기동은 초기화에 30초~1분 걸린다. `healthy`가 나올 때까지 마지막 줄을 다시 친다.

## 5. 백엔드 배포와 Flyway 확인

dev를 main에 올린다(dev→main PR 병합). GitHub Actions가 테스트 뒤 jar를 올리고 `deploy.cmd`를 돌린다.
- 이때 dev에 쌓인 다른 변경(앱 외 백엔드 수정, 자외선 V5 등)도 함께 운영에 나간다. 병합 전에 dev→main 차이를 훑어본다.
`deploy.cmd`는 지금 `app.jar`(PG판)를 `app-prev.jar`로 두고 새 jar로 바꾼 뒤 최대 5분 상태를 본다. 실패하면 PG판 jar로 스스로 되돌리지만 DB가 MySQL이라 뜨지 않는다. 그때는 7단계로 간다.

- 반드시 3~4단계를 마친 뒤 main에 올린다. 먼저 올리면 MySQL판 jar가 PG compose에서 뜨지 못해 배포가 실패한다.

Actions 배포가 성공하면 Flyway 기준선이 들어갔는지 본다.

```
docker exec weathertalk-prod-mysql-1 sh -c "MYSQL_PWD=$MYSQL_PASSWORD mysql -u weathertalk weathertalk -e 'SELECT version, success FROM flyway_schema_history'"
```

`1  1` 한 줄이 나와야 한다. 2 이상 버전이 보이면 PG판 기록이 섞인 것이니 7단계로 간다.

## 6. 점검

어디서든(개발 PC Git Bash 등) 친다.

```
curl -s https://weather-talk.shop/api/v1/terms
curl -s "https://weather-talk.shop/api/v1/terms?platform=TOSS"
curl -s -o /dev/null -w "%{http_code}\n" https://weather-talk.shop/legal/terms-google
curl -s -o /dev/null -w "%{http_code}\n" https://weather-talk.shop/legal/privacy-google
curl -s -o /dev/null -w "%{http_code}\n" -X POST https://weather-talk.shop/api/v1/webhooks/kakao/unlink
curl -s -o /dev/null -w "%{http_code}\n" https://weather-talk.shop/api/v1/home
```

| 명령 | 기대값 |
|---|---|
| `/api/v1/terms` | `PRIVACY`·`SERVICE` 모두 `version` 2, `contentUrl`이 `https://weather-talk.shop/legal/privacy-google`·`.../terms-google` |
| `/api/v1/terms?platform=TOSS` | 2027-01-04 00:00 KST 전에는 위와 같다. 그 뒤에는 `version` 3, `contentUrl`이 `/legal/privacy`·`/legal/terms` |
| `/legal/terms-google`, `/legal/privacy-google` | 200 |
| 웹훅(키 없이 POST) | 401 |
| `/api/v1/home`(동네 없이) | 422 |

운영자 계정을 되살린다. 앱에서 0단계 2에 적은 방법으로 다시 가입한 뒤, 미니 PC에서 MySQL에 들어간다.

```
docker exec -it weathertalk-prod-mysql-1 sh -c "MYSQL_PWD=$MYSQL_PASSWORD mysql -u weathertalk weathertalk"
```

```
SELECT BIN_TO_UUID(id), nickname, joined_at FROM member_member;
UPDATE member_member SET role = 'ADMIN' WHERE id = UUID_TO_BIN('<위에서 본 내 ID>') AND status = 'ACTIVE';
exit
```

- 첫 줄 결과가 내 계정 한 줄이어야 한다. `UPDATE`가 `1 row affected`를 내야 한다.
- 앱에서 글 하나와 사진 하나를 올리고, 관리자 삭제 메뉴가 보이는지 본다.
새 백업 스크립트를 한 번 돌린다.

```
powershell -NoProfile -ExecutionPolicy Bypass -File backup.ps1
```

`Backup completed`가 나오고 `weathertalk-backups\backup-<시각>\database.sql.dpapi`가 생겨야 한다.

## 7. 되돌리기 (PG로 복구)

MySQL에서 문제가 생기면 PG 데이터(`pgdata` 볼륨)와 PG판 jar로 돌아간다.
그사이 MySQL에 쌓인 데이터는 PG로 옮겨지지 않는다. 관리자 계정은 PG에 그대로 있다.

```
dc.bat --profile prod stop backend mysql
type compose.log
copy /y compose.pg.yaml compose.yaml
copy /y app-pg.jar app.jar
copy /y backup.pg.ps1 backup.ps1
dc.bat --profile prod up -d
type compose.log
```

- 5단계 직후라면 `app-prev.jar`도 PG판이다. `app-pg.jar`가 없을 때만 `copy /y app-prev.jar app.jar`를 쓴다.
- main에서 MySQL 병합을 되돌린다(`git revert -m 1 <dev→main 병합 커밋>` PR). 그대로 두면 다음 main 배포가 다시 MySQL판 jar를 올린다. dev도 같이 되돌릴지 정한다.
- `pgdata` 볼륨이 망가졌을 때만 마지막 PG 백업에서 복원한다. `database.dump.dpapi`를 같은 Windows 계정에서 DPAPI로 풀어(`backup.pg.ps1`의 암호화를 거꾸로) `pg_restore --clean -U weathertalk -d weathertalk`로 넣는다. 복원은 아직 연습한 적이 없다.
- 6단계 표대로 다시 점검한다(약관·웹훅·홈 응답은 PG판도 같다). 관리자 계정 단계는 건너뛴다.

## 8. 옛 PG 정리 시점

MySQL로 2주(백업 보관 기간 14일) 이상 문제없이 돌고, 새 백업이 매일 쌓이는 것을 본 뒤 정리한다.

```
docker rm weathertalk-prod-postgres-1
docker volume rm weathertalk-prod_pgdata
docker image rm postgis/postgis:16-3.4
del compose.pg.yaml app-pg.jar backup.pg.ps1
```

`C:\Users\user\weathertalk-pg-final`(마지막 PG 백업)은 개인정보가 담겨 있다.
전환 후 문제가 없으면 **전환일로부터 30일 뒤** 지운다(2026-12-20 사용자 결정). 되돌릴 여유를 두되 처리방침의 가장 짧은 보유 기간(오류 로그 30일)을 넘기지 않기 위해서다.

```
rmdir /s /q C:\Users\user\weathertalk-pg-final
```

- 사진 저장소(seaweedfs `weathertalk-images`)의 옛 사진 파일은 MySQL 쪽에 연결된 행이 없어 앱에 보이지 않지만 파일은 남는다. 같은 30일 시점에 지울지 정한다(지우는 명령은 아직 정하지 않았다).
