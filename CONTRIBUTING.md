# 작업 규칙

## 브랜치

Git Flow를 줄인 방식을 쓴다.

| 브랜치 | 용도 | 만드는 곳 | 합치는 곳 |
|---|---|---|---|
| `main` | 운영. 여기 올라온 백엔드는 미니 PC에 자동 배포된다 | — | — |
| `dev` | 다음 출시를 모으는 곳. 기능을 합쳐 시험한다 | `main` | `main` |
| `feat/<주제>` | 새 기능 | `dev` | `dev` |
| `fix/<주제>` | 출시 전 버그 수정 | `dev` | `dev` |
| `hotfix/<주제>` | 운영 긴급 수정 | `main` | `main`, 그리고 `dev` |

- `main`과 `dev`에는 직접 커밋하지 않는다. 브랜치에서 작업하고 PR(또는 머지)로 합친다.
- `dev` → `main`은 출시할 때만 합친다. 합치기 전에 `dev`에서 CI가 통과해야 한다.
- 다 쓴 `feat/*`, `fix/*` 브랜치는 합친 뒤 지운다.
- 브랜치 이름은 영어 소문자와 `-`로 쓴다. 예: `feat/interest-neighborhood-alias`, `fix/photo-upload-403`.

## 커밋 메시지

Conventional Commits 형식에 한국어 요약을 쓴다.

```
타입(범위): 무엇을 했는지 — 왜 또는 효과
```

- 타입: `feat`(기능), `fix`(버그), `refactor`(동작 그대로 구조 변경), `test`, `docs`, `chore`(빌드·설정·의존성), `ci`(워크플로).
- 범위: `app`, `backend`, 또는 모듈 이름(`member`, `community`, `weather`, `neighborhood` 등).
- 요약은 한 줄, 끝에 마침표를 찍지 않는다.
- 예: `fix(app): 사진 업로드 Content-Type 중복 제거 — 사전 서명 PUT이 403 나던 문제`

## 배포

- 백엔드: `main`에 `backend/**` 또는 `deploy/**` 변경이 올라오면 `.github/workflows/backend.yml`이 테스트 → jar 빌드 → 미니 PC 배포 → 상태 확인을 한다. 실패하면 미니 PC가 이전 jar(`app-prev.jar`)로 되돌린다.
- 앱: `v*` 태그를 푸시하거나 Actions에서 수동 실행하면 `android-release.yml`이 서명된 AAB를 Google Play 내부 테스트 트랙에, `ait-release.yml`이 .ait 번들을 앱인토스 콘솔에 올린다(PR·브랜치 푸시에는 돌지 않는다).
- 앱 출시(Play 프로덕션 승격, 앱인토스 검토 요청·출시)는 각 콘솔에서 손으로 한다. 올리기 전에 `app.json`의 `android.versionCode`를 올린다.

## AI가 짠 코드 검증 순서

AI가 쓰거나 고친 코드는 아래 순서로 검증한다. 판정은 사람이나 AI의 말이 아니라 결정적 도구가 한다.

1. **기대값은 근거에서만 가져온다.** 정책 문서(`docs/to-be/`), ADR(`docs/adr/`), 사용자 결정에서만 가져온다. 테스트 주석에 `파일:줄`을 단다. 사용자 결정이면 날짜와 "정책에 없음, 사용자 결정"을 적는다.
2. **근거가 없으면 테스트를 쓰지 않는다.** 기대값을 지어내지 말고 사용자에게 묻는다. 예: 가중 중앙값 동률(04-feeling.md:665)은 정책에 정함이 없어 속성 테스트에서 뺐다.
3. **테스트를 먼저 쓰고 실패를 확인한다.** 새 테스트는 한 번 실패하는 것을 봐야 믿는다. 속성 테스트는 운영 코드를 일부러 틀리게 바꿔(예: `<`를 `<=`로) 실패와 반례를 확인한 뒤 되돌린다. 되돌린 뒤 `git diff -- src/main`이 비었는지 본다.
4. **결정적 도구로 판정하고 숫자로 보고한다.** 테스트, 속성 테스트(서버 jqwik, 앱 fast-check), 변이 테스트(PIT·Stryker), 린트로 판정한다. 보고에는 "확인했다" 대신 근거 `파일:줄`, 실패한 테스트 이름, 반례(최소 입력), 전후 숫자(테스트 수, 실행 시간, 시도 횟수)를 쓴다.

속성 테스트가 운영 코드의 버그를 찾으면 그 자리에서 고치지 않는다. 반례와 `파일:줄`을 보고하고, 실패하는 테스트는 커밋에서 빼거나 별도 커밋으로 나눈다. `@Disabled`·`test.skip`으로 덮지 않는다.

| 위치 | 도구 | 파일 |
|---|---|---|
| 서버 | jqwik | `backend/src/test/**/*Properties.java` |
| 앱 | fast-check | `app/src/**/__tests__/*.property.test.ts` |

## 울타리 (MySQL 전환 중)

규칙은 글이 아니라 테스트로 지킨다. 걸리면 오류 메시지에 고치는 법이 나온다.

| 테스트 | 막는 것 | 기준 목록 |
|---|---|---|
| `PostgresSyntaxFenceTests` | PostgreSQL 전용 문법(`ON CONFLICT`, `RETURNING`, `::`, PostGIS, 부분 인덱스 등) | `backend/src/test/resources/fence/postgres-syntax-baseline.txt` |
| `SqlLocationFenceTests` | `Repository`·`Store`가 아닌 클래스의 SQL | `backend/src/test/resources/fence/archunit-store/` |

- 기준 목록은 지금 있는 위반이다. 늘면 실패하고, 고쳐서 줄면 목록도 줄여야 통과한다.
- 목록 줄이기: `FENCE_UPDATE=1 ./gradlew test --tests '*PostgresSyntaxFenceTests'`. ArchUnit 목록은 고치면 저절로 줄어든다.
- 위반을 목록에 더해서 통과시키지 않는다.
