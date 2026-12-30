-- MySQL 8 기준선. PostgreSQL 시절 V1~V21을 한 파일로 다시 썼다(운영 데이터는 옮기지 않는다).
-- 공통 규칙
--   식별자: BINARY(16). 시각: DATETIME(6), UTC로 저장(접속 설정 connectionTimeZone=UTC).
--   조건부 유일성: 조건일 때만 값을 갖고 아니면 NULL인 생성 컬럼에 유일 인덱스를 건다(NULL은 유일성 검사에서 빠진다).
--   외래 키는 테이블 수준 FOREIGN KEY로 쓴다(MySQL은 컬럼 옆 REFERENCES를 무시한다).
--   좌표는 위도·경도 DOUBLE로 두고 거리는 애플리케이션이 하버사인으로 계산한다.

-- ─────────────────────────────────────────────────────────────────────────────
-- member 모듈 (docs/to-be/01-member.md §3)
-- ─────────────────────────────────────────────────────────────────────────────

-- 회원. 탈퇴 회원은 닉네임·이메일이 지워진 껍데기로 남는다(회원 ID 재사용 없음).
-- 탈퇴 30일 유예: 신청하면 PENDING_WITHDRAWAL(닉네임·이메일·로그인 계정 유지), 기한이 지나면 WITHDRAWN.
-- PENDING_WITHDRAWAL 동안 withdrawn_at 은 신청 시각이다.
CREATE TABLE member_member (
    id                      BINARY(16)   NOT NULL PRIMARY KEY,
    status                  VARCHAR(20)  NOT NULL,               -- ACTIVE / PENDING_WITHDRAWAL / WITHDRAWN
    nickname                VARCHAR(30),                         -- 탈퇴 시 NULL (즉시 해제)
    nickname_changed_at     DATETIME(6),                         -- 회원이 직접 바꾼 시각. 무작위 부여는 세지 않는다
    temperature_sensitivity VARCHAR(20)  NOT NULL,
    role                    VARCHAR(20)  NOT NULL DEFAULT 'USER',-- USER / ADMIN
    email                   VARCHAR(320),                        -- 선택 정보. 없으면 NULL ("null" 문자열 금지)
    joined_at               DATETIME(6)  NOT NULL,
    withdrawn_at            DATETIME(6),
    retention_hold_until    DATETIME(6),                         -- 분쟁·수사 등으로 보유 기간 삭제를 미룰 때 그 기한
    CONSTRAINT member_member_nickname_uk UNIQUE (nickname),
    CONSTRAINT member_member_status_ck CHECK (status IN ('ACTIVE', 'PENDING_WITHDRAWAL', 'WITHDRAWN')),
    CONSTRAINT member_member_role_ck CHECK (role IN ('USER', 'ADMIN')),
    CONSTRAINT member_member_email_ck CHECK (email IS NULL OR (email <> '' AND lower(email) <> 'null')),
    CONSTRAINT member_member_withdrawn_ck CHECK (status <> 'WITHDRAWN' OR (nickname IS NULL AND email IS NULL))
);
-- 탈퇴 90일 뒤 정리 대상 찾기(WithdrawnMemberRetention)
CREATE INDEX member_withdrawn_retention_idx ON member_member (status, withdrawn_at);

-- 관리자 지정·해제는 운영 절차로만 한다(ADR 0012, FR-MEM-13). 앱·API 경로는 없다.
--   지정: UPDATE member_member SET role = 'ADMIN' WHERE id = UNHEX(REPLACE('<회원 ID>', '-', '')) AND status = 'ACTIVE';
--   해제: UPDATE member_member SET role = 'USER'  WHERE id = UNHEX(REPLACE('<회원 ID>', '-', ''));
-- 현재 요청자 해석은 요청마다 DB의 역할을 읽으므로 즉시 반영된다.

-- 로그인 계정 (제공자, 제공자 고유 ID). 탈퇴 시 삭제되어 같은 제공자 계정으로 즉시 재가입할 수 있다.
-- 제공자 고유 ID는 대소문자를 구분해 비교한다(utf8mb4_bin).
CREATE TABLE member_login_account (
    id                           BINARY(16)   NOT NULL PRIMARY KEY,
    member_id                    BINARY(16)   NOT NULL,
    provider                     VARCHAR(20)  NOT NULL,
    provider_user_id             VARCHAR(255) COLLATE utf8mb4_bin NOT NULL,
    linked_at                    DATETIME(6)  NOT NULL,
    -- 제공자 연결 해제용 자격(애플·구글 갱신 토큰). 암호화(AES-GCM, 키는 MEMBER_PROVIDER_TOKEN_KEY)해 보관하며 원문은 남기지 않는다.
    -- 카카오는 어드민 키 + 회원번호로 해제하므로 비어 있다.
    unlink_credential            TEXT,
    unlink_credential_updated_at DATETIME(6),
    CONSTRAINT member_login_account_provider_uk UNIQUE (provider, provider_user_id),
    CONSTRAINT member_login_account_member_provider_uk UNIQUE (member_id, provider),
    FOREIGN KEY (member_id) REFERENCES member_member (id)
);

-- 가입 티켓. 원문은 앱에만 있고 서버는 해시만 보관한다(위조·재사용 방지, 1회 사용).
CREATE TABLE member_signup_ticket (
    token_hash        VARCHAR(64)  NOT NULL PRIMARY KEY,
    provider          VARCHAR(20)  NOT NULL,
    provider_user_id  VARCHAR(255) NOT NULL,
    email             VARCHAR(320),
    issued_at         DATETIME(6)  NOT NULL,
    expires_at        DATETIME(6)  NOT NULL,
    used_at           DATETIME(6),
    -- 처음 보는 로그인 계정으로 로그인했을 때 받은 자격을 가입 완료까지 들고 간다(가입 티켓과 같은 수명).
    unlink_credential TEXT
);
CREATE INDEX member_signup_ticket_expires_idx ON member_signup_ticket (expires_at);

-- 로그인 세션. 갱신 토큰은 세션의 현재 세대만 유효하다(회전·재사용 탐지).
CREATE TABLE member_login_session (
    id         BINARY(16)  NOT NULL PRIMARY KEY,
    member_id  BINARY(16)  NOT NULL,
    status     VARCHAR(20) NOT NULL,          -- ACTIVE / REVOKED
    generation INT         NOT NULL,
    started_at DATETIME(6) NOT NULL,
    rotated_at DATETIME(6),                   -- 마지막 회전 시각 (같은 세대 중복 요청 유예 판정)
    revoked_at DATETIME(6),
    CONSTRAINT member_login_session_status_ck CHECK (status IN ('ACTIVE', 'REVOKED')),
    FOREIGN KEY (member_id) REFERENCES member_member (id)
);
CREATE INDEX member_login_session_member_idx ON member_login_session (member_id);

-- 약관 버전. 종류별 현재 시행 버전 = 시행 시각이 지난 가장 높은 버전.
CREATE TABLE member_terms (
    kind           VARCHAR(40)  NOT NULL,
    version        INT          NOT NULL,
    title          VARCHAR(100) NOT NULL,
    required       BOOLEAN      NOT NULL,
    major_revision BOOLEAN      NOT NULL,              -- 중대 개정(필수 약관이면 기존 회원 재동의 필요)
    effective_at   DATETIME(6)  NOT NULL,
    content_url    VARCHAR(500) NOT NULL,
    audience       VARCHAR(12)  NOT NULL DEFAULT 'COMMON',  -- COMMON / NATIVE / TOSS. 버전 번호는 종류별로 하나로 이어진다
    PRIMARY KEY (kind, version),
    CONSTRAINT member_terms_audience_ck CHECK (audience IN ('COMMON', 'NATIVE', 'TOSS'))
);

-- 약관 동의 이력: (회원, 종류, 버전)당 1건 (BR-MEM-06).
CREATE TABLE member_terms_agreement (
    member_id BINARY(16)  NOT NULL,
    kind      VARCHAR(40) NOT NULL,
    version   INT         NOT NULL,
    agreed_at DATETIME(6) NOT NULL,
    PRIMARY KEY (member_id, kind, version),
    FOREIGN KEY (member_id) REFERENCES member_member (id),
    FOREIGN KEY (kind, version) REFERENCES member_terms (kind, version)
);

-- 약관 기준 데이터 (01-member.md §3.5). 본문은 자리표시다. 법률 검토 후 실제 본문 위치(content_url)와
-- 시행 시각으로 새 버전 마이그레이션을 추가한다. 시행 시각은 UTC다(아래는 2026-01-01 00:00 KST).
-- 새 버전 등록 예(중대 개정이면 기존 회원 재동의 필요):
--   INSERT INTO member_terms VALUES ('SERVICE', 2, '서비스 이용약관', true, true, '<UTC 시행 시각>', '<본문 URL>');
-- 위치기반서비스 이용약관은 위치정보법 검토 결과에 따라 추가한다(01 §3.5, README 남은 외부 확인 사항).
INSERT INTO member_terms (kind, version, title, required, major_revision, effective_at, content_url) VALUES
    ('SERVICE', 1, '서비스 이용약관(자리표시)', true, true, '2025-12-31 15:00:00', 'about:blank#terms-service-v1-placeholder'),
    ('PRIVACY', 1, '개인정보 처리방침(자리표시)', true, true, '2025-12-31 15:00:00', 'about:blank#terms-privacy-v1-placeholder');
-- 2판: 공개한 본문(2026-12-18 00:00 KST 시행). 기존 앱 모두에 쓰는 공통판(Android, Google Play판 본문)이다.
-- 자리표시에 동의한 회원은 본문을 본 적이 없으므로 중대 개정으로 두어 다시 동의를 받는다.
INSERT INTO member_terms (kind, version, title, required, major_revision, effective_at, content_url) VALUES
    ('SERVICE', 2, '서비스 이용약관', true, true, '2026-12-17 15:00:00', 'https://weather-talk.shop/legal/terms-google'),
    ('PRIVACY', 2, '개인정보 처리방침', true, true, '2026-12-17 15:00:00', 'https://weather-talk.shop/legal/privacy-google');
-- 3판: 토스판. 새로 동의를 받는다. 2027-01-04 00:00 KST 시행.
INSERT INTO member_terms (kind, version, title, required, major_revision, effective_at, content_url, audience) VALUES
    ('SERVICE', 3, '서비스 이용약관', true, true, '2027-01-03 15:00:00', 'https://weather-talk.shop/legal/terms', 'TOSS'),
    ('PRIVACY', 3, '개인정보 처리방침', true, true, '2027-01-03 15:00:00', 'https://weather-talk.shop/legal/privacy', 'TOSS');

-- 탈퇴 회원의 약관 동의 증빙. 회원 행이 지워진 뒤에도 탈퇴일(KST)로부터 1년 보관한다(회원 표를 참조하지 않는다).
CREATE TABLE member_withdrawn_terms_evidence (
    member_id  BINARY(16)  NOT NULL,
    kind       VARCHAR(40) NOT NULL,
    version    INT         NOT NULL,
    agreed_at  DATETIME(6) NOT NULL,
    expires_at DATETIME(6) NOT NULL,
    PRIMARY KEY (member_id, kind, version)
);
CREATE INDEX member_withdrawn_terms_evidence_expiry_idx ON member_withdrawn_terms_evidence (expires_at);

-- 제공자 연결 해제 작업 (FR-MEM-09 규칙 3~5). 탈퇴·로그인 계정 해제 트랜잭션에서 기록하고, 커밋 후 비동기로 실행·재시도한다.
-- 회원 ID는 남기지 않는다(탈퇴 후 추적 불가). 실행 직전 같은 로그인 계정이 다시 연결돼 있으면 취소한다.
CREATE TABLE member_external_unlink (
    id               BINARY(16)   NOT NULL PRIMARY KEY,
    provider         VARCHAR(20)  NOT NULL,
    provider_user_id VARCHAR(255) NOT NULL,
    reason           VARCHAR(20)  NOT NULL,              -- WITHDRAWAL / ACCOUNT_UNLINK
    credential       TEXT,                               -- 암호화된 연결 해제용 자격. 성공·취소 즉시, 실패는 retention 뒤 파기
    status           VARCHAR(20)  NOT NULL,              -- PENDING / SUCCEEDED / FAILED / CANCELLED / SKIPPED
    attempts         INT          NOT NULL,
    next_attempt_at  DATETIME(6)  NOT NULL,
    lease_until      DATETIME(6),                        -- 실행 중 점유(다중 인스턴스 중복 호출 방지)
    last_error       VARCHAR(500),
    created_at       DATETIME(6)  NOT NULL,
    completed_at     DATETIME(6),
    CONSTRAINT member_external_unlink_status_ck CHECK (status IN ('PENDING', 'SUCCEEDED', 'FAILED', 'CANCELLED', 'SKIPPED')),
    CONSTRAINT member_external_unlink_reason_ck CHECK (reason IN ('WITHDRAWAL', 'ACCOUNT_UNLINK'))
);
-- 재시도 대상: status = 'PENDING' AND next_attempt_at <= 지금
CREATE INDEX member_external_unlink_due_idx ON member_external_unlink (status, next_attempt_at);

-- ─────────────────────────────────────────────────────────────────────────────
-- neighborhood 모듈 (docs/to-be/02-neighborhood.md §3). 사람의 좌표는 어디에도 저장하지 않는다(ADR 0009).
-- ─────────────────────────────────────────────────────────────────────────────

-- 동네 기준 데이터 적재 이력 (버전 단위 통째 적재)
CREATE TABLE nbr_dataset_version (
    version       VARCHAR(40) NOT NULL PRIMARY KEY,
    loaded_at     DATETIME(6) NOT NULL,
    total_count   INT NOT NULL,
    added_count   INT NOT NULL,
    changed_count INT NOT NULL,
    retired_count INT NOT NULL
);

-- 동네(행정동). 동네 ID = 행정동 코드(shared Ids.NeighborhoodId). 런타임 요청으로 생기지 않고 적재로만 생긴다.
-- 동네 판정은 기상청 행정동 대표점 기준이다(ADR 0016). 경계는 두지 않는다.
CREATE TABLE nbr_neighborhood (
    code               VARCHAR(10) NOT NULL PRIMARY KEY,
    sido_name          VARCHAR(40) NOT NULL,
    sigungu_name       VARCHAR(40) NOT NULL,
    eupmyeondong_name  VARCHAR(40) NOT NULL,
    representative_lat DOUBLE      NOT NULL,     -- 행정동 대표점(사람의 위치 아님)
    representative_lon DOUBLE      NOT NULL,
    grid_nx            INT         NOT NULL,     -- 기상청 단기예보 격자
    grid_ny            INT         NOT NULL,
    status             VARCHAR(10) NOT NULL,     -- VALID / RETIRED
    dataset_version    VARCHAR(40) NOT NULL,
    CONSTRAINT nbr_neighborhood_status_ck CHECK (status IN ('VALID', 'RETIRED')),
    FOREIGN KEY (dataset_version) REFERENCES nbr_dataset_version (version)
);
CREATE INDEX nbr_neighborhood_grid_idx ON nbr_neighborhood (grid_nx, grid_ny);

-- 회원의 현재 동네: 회원당 0~1행, 덮어쓰기(좌표·이동 이력 없음)
CREATE TABLE nbr_current_neighborhood (
    member_id         BINARY(16)  NOT NULL PRIMARY KEY,
    neighborhood_code VARCHAR(10) NOT NULL,
    confirmed_at      DATETIME(6) NOT NULL,
    FOREIGN KEY (neighborhood_code) REFERENCES nbr_neighborhood (code)
);
CREATE INDEX nbr_current_neighborhood_confirmed_idx ON nbr_current_neighborhood (confirmed_at);

-- 관심 동네: 회원당 최대 neighborhood.max-interest 개, 중복 없음
CREATE TABLE nbr_interest_neighborhood (
    member_id         BINARY(16)  NOT NULL,
    neighborhood_code VARCHAR(10) NOT NULL,
    position          INT         NOT NULL,
    registered_at     DATETIME(6) NOT NULL,
    -- 별칭(선택): "회사", "부모님 댁"처럼 이용자가 붙이는 이름. 길이 제한(neighborhood.alias-max-length)은 애플리케이션이 검사한다.
    alias             VARCHAR(40),
    PRIMARY KEY (member_id, neighborhood_code),
    FOREIGN KEY (neighborhood_code) REFERENCES nbr_neighborhood (code)
);

-- 동네별 알림 구독 수(활성 사유, FR-NBR-10, BR-NBR-09). notification이 증감 명령으로 갱신하고,
-- 어긋남은 notification의 대조 배치가 전체 값으로 바로잡는다. 구독의 종류·기기는 알지 못한다.
CREATE TABLE nbr_notification_subscription (
    neighborhood_code  VARCHAR(10) NOT NULL PRIMARY KEY,
    subscription_count INT         NOT NULL,
    updated_at         DATETIME(6) NOT NULL,
    CONSTRAINT nbr_notification_subscription_count_ck CHECK (subscription_count >= 0),
    FOREIGN KEY (neighborhood_code) REFERENCES nbr_neighborhood (code)
);

-- ─────────────────────────────────────────────────────────────────────────────
-- weather 모듈 (docs/to-be/03-weather.md §3). 수집 결과는 수집 단위(예보 격자·중기 구역·측정소·자외선 구역)로 저장하고,
-- 조회·판정이 하나의 사본을 함께 쓴다(ADR 0005). 같은 수집 단위·발표 시각의 결과는 통째로 교체한다(부분 갱신 없음).
-- 신선도는 저장하지 않는다(조회 시점에 발표 시각으로 판정). 사람의 좌표는 저장하지 않는다(ADR 0009).
-- ─────────────────────────────────────────────────────────────────────────────

-- 수집 상태: 수집 단위 × 데이터 종류마다 1건 (03 §3.2)
CREATE TABLE weather_collect_state (
    kind                   VARCHAR(20) NOT NULL,
    unit_key               VARCHAR(40) NOT NULL,
    last_success_issued_at DATETIME(6),
    last_attempt_at        DATETIME(6),
    last_attempt_target    DATETIME(6),
    last_result            VARCHAR(20),
    consecutive_failures   INT NOT NULL DEFAULT 0,
    PRIMARY KEY (kind, unit_key)
);

-- 초단기실황(현재 관측). 과거 관측 조회를 위해 weather.retention.observation 동안 보관
CREATE TABLE weather_observation (
    grid_nx                INT NOT NULL,
    grid_ny                INT NOT NULL,
    observed_at            DATETIME(6) NOT NULL,
    temperature            DOUBLE,
    humidity               DOUBLE,
    wind_speed             DOUBLE,
    precip_lower           DOUBLE,
    precip_upper           DOUBLE,
    precip_lower_exclusive BOOLEAN,
    precipitation_type     VARCHAR(12),
    collected_at           DATETIME(6) NOT NULL,
    PRIMARY KEY (grid_nx, grid_ny, observed_at)
);

-- 단기예보 발표분
CREATE TABLE weather_short_term_issue (
    grid_nx      INT NOT NULL,
    grid_ny      INT NOT NULL,
    issued_at    DATETIME(6) NOT NULL,
    collected_at DATETIME(6) NOT NULL,
    PRIMARY KEY (grid_nx, grid_ny, issued_at)
);

-- 단기예보 칸: (격자, 발표 시각, 예보 시각[날짜+시각]) 하나에 한 행
CREATE TABLE weather_short_term_slot (
    grid_nx                   INT NOT NULL,
    grid_ny                   INT NOT NULL,
    issued_at                 DATETIME(6) NOT NULL,
    forecast_at               DATETIME(6) NOT NULL,
    temperature               DOUBLE,
    humidity                  DOUBLE,
    wind_speed                DOUBLE,
    precipitation_probability INT,
    precipitation_type        VARCHAR(12),
    precip_lower              DOUBLE,
    precip_upper              DOUBLE,
    precip_lower_exclusive    BOOLEAN,
    snow_lower                DOUBLE,
    snow_upper                DOUBLE,
    snow_lower_exclusive      BOOLEAN,
    sky                       VARCHAR(16),
    daily_max                 DOUBLE,
    daily_min                 DOUBLE,
    PRIMARY KEY (grid_nx, grid_ny, issued_at, forecast_at),
    FOREIGN KEY (grid_nx, grid_ny, issued_at) REFERENCES weather_short_term_issue (grid_nx, grid_ny, issued_at) ON DELETE CASCADE
);

-- 중기 육상예보(구역별)
CREATE TABLE weather_mid_land (
    region_id                    VARCHAR(12) NOT NULL,
    issued_at                    DATETIME(6) NOT NULL,
    forecast_date                DATE NOT NULL,
    am_sky                       VARCHAR(16),
    pm_sky                       VARCHAR(16),
    am_precipitation_probability INT,
    pm_precipitation_probability INT,
    am_precipitation_type        VARCHAR(12),
    pm_precipitation_type        VARCHAR(12),
    collected_at                 DATETIME(6) NOT NULL,
    PRIMARY KEY (region_id, issued_at, forecast_date)
);

-- 중기 기온(지점별)
CREATE TABLE weather_mid_temperature (
    region_id       VARCHAR(12) NOT NULL,
    issued_at       DATETIME(6) NOT NULL,
    forecast_date   DATE NOT NULL,
    min_temperature DOUBLE,
    max_temperature DOUBLE,
    collected_at    DATETIME(6) NOT NULL,
    PRIMARY KEY (region_id, issued_at, forecast_date)
);

-- 대기질 측정(측정소별)
CREATE TABLE weather_air_measurement (
    station_name VARCHAR(40) NOT NULL,
    measured_at  DATETIME(6) NOT NULL,
    pm10         DOUBLE,
    pm25         DOUBLE,
    pm10_grade   VARCHAR(12),
    pm25_grade   VARCHAR(12),
    ozone_grade  VARCHAR(12),
    collected_at DATETIME(6) NOT NULL,
    PRIMARY KEY (station_name, measured_at)
);

-- 에어코리아 측정소 목록 (getMsrstnList 동기화). 동네 → 측정소 대응은 이 목록의 좌표로 계산한다.
-- 좌표는 기술문서(측정소정보 v1.2, ver=1.1)의 dmX(경도)·dmY(위도) WGS84 값이다. 공공 시설 위치라 ADR 0009(사람 좌표 비저장)와 무관하다.
CREATE TABLE weather_air_station (
    station_name   VARCHAR(40) NOT NULL PRIMARY KEY, -- 에어코리아 측정소명(측정 조회의 식별자)
    address        VARCHAR(510),
    network_name   VARCHAR(20),                      -- 측정망(mangName): 도시대기, 도로변대기 등
    measured_items VARCHAR(100),                     -- 측정 항목(item) 원문
    installed_year VARCHAR(4),
    latitude       DOUBLE,                           -- 좌표가 없거나 이상하면 둘 다 비우고 대응에서 뺀다
    longitude      DOUBLE,
    synced_at      DATETIME(6) NOT NULL,             -- 마지막으로 목록에서 확인된 동기화 시각
    closed_at      DATETIME(6),                      -- 목록에서 빠진(폐지) 시각. 다시 나타나면 비운다
    CONSTRAINT weather_air_station_location_ck CHECK ((latitude IS NULL) = (longitude IS NULL))
);

-- 자외선 지수(생활기상지수 행정구역별)
CREATE TABLE weather_uv_index (
    area_no      VARCHAR(10) NOT NULL,
    issued_at    DATETIME(6) NOT NULL,
    forecast_at  DATETIME(6) NOT NULL,
    uv_value     INT,
    collected_at DATETIME(6) NOT NULL,
    PRIMARY KEY (area_no, issued_at, forecast_at)
);

-- 현장 제보 (03 §3.7). 회원 ID는 탈퇴 시 비운다(§6.4). 같은 회원·동네·축 min-interval 안의 새 제보는 이전 제보를 대체한다:
-- 이전 행은 replaced_at을 채워 집계에서 빼고 하루 한도 계산에는 남긴다(취소한 제보도 마찬가지, FR-WEA-14 규칙 6).
CREATE TABLE weather_field_report (
    id                BINARY(16)  NOT NULL PRIMARY KEY,
    neighborhood_code VARCHAR(10) NOT NULL,
    member_id         BINARY(16),
    axis              VARCHAR(20) NOT NULL,
    kind              VARCHAR(20) NOT NULL,
    reported_at       DATETIME(6) NOT NULL,
    replaced_at       DATETIME(6),
    canceled_at       DATETIME(6)
);
-- 현황 집계·기준 도달 판정: 동네 + 축 + 제보 시각 창
CREATE INDEX weather_field_report_neighborhood_idx ON weather_field_report (neighborhood_code, axis, reported_at);
-- 대체 대상·하루 한도
CREATE INDEX weather_field_report_member_idx ON weather_field_report (member_id, reported_at);
-- 보존 기간 정리
CREATE INDEX weather_field_report_reported_idx ON weather_field_report (reported_at);

-- 현장 제보 강수 발행 기록: (동네, 강수 형태)별 마지막 현장제보강수기준도달함 발행 시각 (BR-WEA-17 재발행 억제)
CREATE TABLE weather_field_report_precip_publication (
    neighborhood_code  VARCHAR(10) NOT NULL,
    precipitation_type VARCHAR(12) NOT NULL,
    last_published_at  DATETIME(6) NOT NULL,
    reporter_count     INT NOT NULL,
    PRIMARY KEY (neighborhood_code, precipitation_type)
);

-- 강수 구간 발행 기록: 동네별로 발행한 강수 구간 (BR-WEA-20 중복 방지)
CREATE TABLE weather_precip_episode (
    neighborhood_code VARCHAR(10) NOT NULL,
    expected_start_at DATETIME(6) NOT NULL,
    published_at      DATETIME(6) NOT NULL,
    basis_issued_at   DATETIME(6) NOT NULL,
    -- 구간 시작 후 마지막으로 강수가 확인된 시각(dry-gap 판정용)
    last_wet_at       DATETIME(6),
    PRIMARY KEY (neighborhood_code, expected_start_at)
);

-- ─────────────────────────────────────────────────────────────────────────────
-- feeling 모듈 (docs/to-be/04-feeling.md §3). 체감 기록은 게시글과 독립된 데이터셋이다(ADR 0004).
-- 좌표는 저장하지 않는다(ADR 0009). 회원 ID는 탈퇴 시 비우고 나머지는 익명으로 보존한다(FR-FEL-09).
-- ─────────────────────────────────────────────────────────────────────────────

CREATE TABLE feeling_record (
    id                             BINARY(16)  NOT NULL PRIMARY KEY,
    member_id                      BINARY(16),
    neighborhood_code              VARCHAR(10) NOT NULL,
    -- 생성 시각: 덮어쓰기 간격 판정 기준, 덮어써도 바뀌지 않는다(BR-FEL-04)
    created_at                     DATETIME(6) NOT NULL,
    -- 기록 시각: 마지막으로 내용이 정해진 시각, 집계 시간 창 기준
    recorded_at                    DATETIME(6) NOT NULL,
    temperature_level              SMALLINT NOT NULL CHECK (temperature_level BETWEEN 1 AND 7),
    humidity_level                 SMALLINT CHECK (humidity_level BETWEEN 1 AND 5),
    wind_level                     SMALLINT CHECK (wind_level BETWEEN 1 AND 3),
    -- 기록 시점 온도 민감도(복사본)
    temperature_sensitivity        VARCHAR(20) NOT NULL,
    source                         VARCHAR(30) NOT NULL,
    -- 피드백 정보: 출처가 FEEDBACK·DIRECT_WITH_FEEDBACK일 때만
    feedback_answer                VARCHAR(10),
    feedback_shown_level           SMALLINT CHECK (feedback_shown_level BETWEEN 1 AND 7),
    feedback_shown_source          VARCHAR(30),
    feedback_shown_mapping_version INT,
    -- 관측 스냅샷(§3.3): 확보 실패 시 status = MISSING, 값은 비어 있을 수 있다
    snapshot_status                VARCHAR(10) NOT NULL,
    snapshot_observed_at           DATETIME(6),
    snapshot_temperature           DOUBLE,
    snapshot_humidity              DOUBLE,
    snapshot_wind_speed            DOUBLE,
    snapshot_pm10                  DOUBLE,
    snapshot_pm25                  DOUBLE,
    snapshot_precipitation_type    VARCHAR(12),
    -- 항목별 출처(weather ValueSource: OBSERVATION/FORECAST/MEASUREMENT)
    snapshot_temperature_source    VARCHAR(12),
    snapshot_humidity_source       VARCHAR(12),
    snapshot_wind_speed_source     VARCHAR(12),
    snapshot_air_source            VARCHAR(12),
    CONSTRAINT feeling_record_feedback_info CHECK (
        (source = 'DIRECT' AND feedback_answer IS NULL)
        OR (source <> 'DIRECT' AND feedback_answer IS NOT NULL AND feedback_shown_level IS NOT NULL))
);
-- 동네 체감 집계: 동네 + 기록 시각 창
CREATE INDEX feeling_record_neighborhood_recorded_idx ON feeling_record (neighborhood_code, recorded_at);
-- 덮어쓰기 대상·최근 기록·마이페이지 목록
CREATE INDEX feeling_record_member_idx ON feeling_record (member_id, neighborhood_code, created_at);
CREATE INDEX feeling_record_member_recorded_idx ON feeling_record (member_id, recorded_at);
-- (위 인덱스는 탈퇴로 회원 ID가 빈 기록의 1년 보유 기간 정리(member_id IS NULL AND recorded_at <= 기한)에도 쓴다)
-- 매핑 입력(스냅샷 확보 기록, 기록 시각 범위)과 백필 대상(미확보, 기록 시각 범위)
CREATE INDEX feeling_record_snapshot_recorded_idx ON feeling_record (snapshot_status, recorded_at);

-- 그룹 대표 체감 (개인정보 보유 기간). 오래 남기는 값은 그룹·기온 구간·대표 단계뿐이다(개인 값·표본 수 없음).
CREATE TABLE feeling_group_baseline (
    temperature_sensitivity VARCHAR(20) NOT NULL,
    temp_min                INT         NOT NULL,
    temp_max                INT         NOT NULL,
    bin_width               INT         NOT NULL,
    temperature_bin         SMALLINT    NOT NULL,
    temperature_level       SMALLINT    NOT NULL CHECK (temperature_level BETWEEN 1 AND 7),
    PRIMARY KEY (temperature_sensitivity, temp_min, temp_max, bin_width, temperature_bin)
);

-- 매핑 버전 (§3.5): 한 번의 재계산 결과. 만들어진 뒤 셀은 바뀌지 않는다(불변식 6).
-- 상태: CREATED → APPLIED(적용 중) → ARCHIVED(보관) → DISCARDED(폐기, 셀 삭제) / CREATED → REJECTED(거부)
CREATE TABLE feeling_mapping_version (
    version             INT         NOT NULL PRIMARY KEY,
    status              VARCHAR(10) NOT NULL,
    created_at          DATETIME(6) NOT NULL,
    -- 입력 기간: 기록 시각이 (input_from, input_to]
    input_from          DATETIME(6) NOT NULL,
    input_to            DATETIME(6) NOT NULL,
    -- 사용한 설정값(계절 구분·구간 정의·최소 표본 수·피드백 가중치). 조회 때 구간은 이 값으로 정한다
    settings            JSON NOT NULL,
    -- 검증 결과(BR-FEL-15): 채운 셀 수, 단조성 위반으로 비운 축약 셀, 거부 사유
    validation          JSON NOT NULL,
    -- 적중률(FR-FEL-06 규칙 5): 직전 실행 이후 피드백의 산출 출처·매핑 버전별 응답 분포
    hit_rate            JSON NOT NULL,
    applied_at          DATETIME(6),
    archived_at         DATETIME(6),
    status_when_applied VARCHAR(10) AS (CASE WHEN status = 'APPLIED' THEN status END) VIRTUAL
);
-- 적용 중인 버전은 최대 하나(불변식 6)
CREATE UNIQUE INDEX feeling_mapping_version_applied_uq ON feeling_mapping_version (status_when_applied);

-- 버전 번호는 지운 버전과도 겹치지 않게 이 한 줄짜리 표에서 받는다(번호로 셀을 캐시하므로).
-- 받는 법: UPDATE feeling_mapping_version_seq SET next_val = LAST_INSERT_ID(next_val + 1); 그다음 SELECT LAST_INSERT_ID();
CREATE TABLE feeling_mapping_version_seq (
    next_val BIGINT NOT NULL
);
INSERT INTO feeling_mapping_version_seq (next_val) VALUES (0);

-- 매핑 셀(세 층). DETAIL = 계절·기온·습도·풍속, NO_SEASON = 기온·습도·풍속, COARSE = 기온만
CREATE TABLE feeling_mapping_cell (
    version                 INT         NOT NULL,
    layer                   VARCHAR(10) NOT NULL,
    temperature_sensitivity VARCHAR(20) NOT NULL,
    season                  VARCHAR(10),
    temperature_bin         SMALLINT NOT NULL,
    humidity_bin            SMALLINT,
    wind_bin                SMALLINT,
    temperature_level       SMALLINT NOT NULL CHECK (temperature_level BETWEEN 1 AND 7),
    humidity_level          SMALLINT CHECK (humidity_level BETWEEN 1 AND 5),
    wind_level              SMALLINT CHECK (wind_level BETWEEN 1 AND 3),
    -- 근거 표본 수(가중 전 건수)와 온도 범주 가중 합
    sample_count            INT    NOT NULL,
    weighted_count          DOUBLE NOT NULL,
    FOREIGN KEY (version) REFERENCES feeling_mapping_version (version) ON DELETE CASCADE
);
CREATE INDEX feeling_mapping_cell_version_idx ON feeling_mapping_cell (version);

-- 민감도 보정 제안 (§3.6). 상태: OFFERED(제안됨) → ACCEPTED / DECLINED / EXPIRED / INVALIDATED(무효)
CREATE TABLE feeling_calibration_offer (
    id                      BINARY(16)  NOT NULL PRIMARY KEY,
    member_id               BINARY(16)  NOT NULL,
    current_sensitivity     VARCHAR(20) NOT NULL,
    suggested_sensitivity   VARCHAR(20) NOT NULL,
    -- 근거: 판정에 쓴 기록 수(가중 전·후)와 그룹별 가중 평균 오차, 예상 단계에 쓴 매핑 버전
    record_count            INT    NOT NULL,
    weighted_record_count   DOUBLE NOT NULL,
    error_heat_sensitive    DOUBLE NOT NULL,
    error_normal            DOUBLE NOT NULL,
    error_cold_sensitive    DOUBLE NOT NULL,
    mapping_version         INT    NOT NULL,
    judged_at               DATETIME(6) NOT NULL,
    expires_at              DATETIME(6) NOT NULL,
    status                  VARCHAR(12) NOT NULL,
    responded_at            DATETIME(6),
    member_id_when_offered  BINARY(16) AS (CASE WHEN status = 'OFFERED' THEN member_id END) VIRTUAL
);
-- 회원당 제안됨 상태는 최대 하나(불변식 7)
CREATE UNIQUE INDEX feeling_calibration_offer_offered_uq ON feeling_calibration_offer (member_id_when_offered);
CREATE INDEX feeling_calibration_offer_member_idx ON feeling_calibration_offer (member_id, judged_at);

-- 보정 제안 빈도 제한 기준 시각(BR-FEL-17 규칙 6)
CREATE TABLE feeling_calibration_member (
    member_id                   BINARY(16) NOT NULL PRIMARY KEY,
    last_judged_at              DATETIME(6),
    last_declined_at            DATETIME(6),
    last_sensitivity_changed_at DATETIME(6)
);

-- ─────────────────────────────────────────────────────────────────────────────
-- community 모듈 (docs/to-be/05-community.md §3). 다른 모듈의 데이터는 ID로만 참조한다(ADR 0010).
-- 게시글·댓글·좋아요는 물리 삭제하고 숨김 상태를 두지 않는다(ADR 0003, 0012). 좌표는 저장하지 않는다(ADR 0009).
-- ─────────────────────────────────────────────────────────────────────────────

CREATE TABLE community_post (
    id                BINARY(16)  NOT NULL PRIMARY KEY,
    author_id         BINARY(16)  NOT NULL,
    -- 게시글의 동네: 작성 직전 현재 동네 확정 결과, 이후 바뀌지 않는다(BR-COM-01)
    neighborhood_code VARCHAR(10) NOT NULL,
    -- 길이 제한은 운영 파라미터(community.post.*)라 DB에 두지 않는다
    body              TEXT NOT NULL,
    feeling_record_id BINARY(16),
    created_at        DATETIME(6) NOT NULL,
    updated_at        DATETIME(6)
);
-- 피드: 동네 + (작성 시각, ID) 내림차순 커서(BR-COM-08). 인기글 후보도 같은 인덱스로 찾는다.
CREATE INDEX community_post_feed_idx ON community_post (neighborhood_code, created_at DESC, id DESC);
-- 내가 쓴 글, 탈퇴 정리
CREATE INDEX community_post_author_idx ON community_post (author_id, created_at DESC, id DESC);

-- 상위 댓글이 지워지면 답글도 함께 지운다(parent_id 연쇄 삭제). MySQL은 연쇄 동작이 걸린 컬럼을 CHECK에 쓰지 못하므로
-- '삭제된 댓글 자리는 상위 댓글이다'(parent_id IS NULL)는 서비스가 지킨다(답글이 남은 댓글만 자리로 바꾼다).
CREATE TABLE community_comment (
    id         BINARY(16)  NOT NULL PRIMARY KEY,
    post_id    BINARY(16)  NOT NULL,
    -- 없으면 댓글, 있으면 답글. 상위는 항상 댓글이다(깊이 1) — 서비스가 검증한다
    parent_id  BINARY(16),
    -- 삭제된 댓글 자리(DELETED)는 작성자·본문이 없다
    author_id  BINARY(16),
    body       TEXT,
    status     VARCHAR(10) NOT NULL,
    created_at DATETIME(6) NOT NULL,
    updated_at DATETIME(6),
    CONSTRAINT community_comment_status_ck CHECK (status IN ('ACTIVE', 'DELETED')),
    CONSTRAINT community_comment_deleted_ck CHECK (
        (status = 'ACTIVE' AND author_id IS NOT NULL AND body IS NOT NULL)
        OR (status = 'DELETED' AND author_id IS NULL AND body IS NULL)),
    FOREIGN KEY (post_id) REFERENCES community_post (id) ON DELETE CASCADE,
    FOREIGN KEY (parent_id) REFERENCES community_comment (id) ON DELETE CASCADE
);
-- 댓글 목록: 게시글의 댓글(parent_id IS NULL)을 (작성 시각, ID) 오름차순 커서로, 답글은 상위 댓글별로
CREATE INDEX community_comment_post_idx ON community_comment (post_id, parent_id, created_at, id);
CREATE INDEX community_comment_parent_idx ON community_comment (parent_id, created_at, id);
CREATE INDEX community_comment_author_idx ON community_comment (author_id);

-- 좋아요: (게시글, 회원)당 1건을 저장소가 보장한다(BR-COM-11). 레코드를 지워도 게시글·회원에는 영향이 없다(legacy 03-#9).
CREATE TABLE community_like (
    post_id    BINARY(16)  NOT NULL,
    member_id  BINARY(16)  NOT NULL,
    created_at DATETIME(6) NOT NULL,
    PRIMARY KEY (post_id, member_id),
    FOREIGN KEY (post_id) REFERENCES community_post (id) ON DELETE CASCADE
);
CREATE INDEX community_like_member_idx ON community_like (member_id);

-- 게시글 이미지 (§3.2). 상태: UPLOADING(사전 서명 발급, 업로드 확인 전) → UNATTACHED(미첨부) → ATTACHED → DISPOSABLE(정리 대상)
-- 파일은 객체 저장소에 있고 여기에는 키만 둔다. 정리 배치가 파일을 지운 뒤 행을 지운다(FR-COM-14).
-- 게시글을 지우기 전에 서비스가 그 이미지를 DISPOSABLE·post_id NULL로 돌린다(BR-COM-09). 첨부 CHECK가 post_id를 쓰므로
-- 외래 키에 연쇄 동작(SET NULL)을 두지 않는다(MySQL 제약. 첨부 CHECK 때문에 원래도 쓰이지 않던 동작이다).
CREATE TABLE community_post_image (
    id           BINARY(16)   NOT NULL PRIMARY KEY,
    uploader_id  BINARY(16)   NOT NULL,
    post_id      BINARY(16),
    position     SMALLINT,
    status       VARCHAR(12)  NOT NULL,
    -- 앱이 원본을 올리는 임시 키. 업로드 확인(메타데이터 제거) 뒤 지운다
    upload_key   VARCHAR(200) NOT NULL,
    -- 메타데이터를 지우고 다시 인코딩한 저장본 키
    object_key   VARCHAR(200),
    content_type VARCHAR(50),
    size_bytes   BIGINT,
    width        INT,
    height       INT,
    created_at   DATETIME(6)  NOT NULL,
    uploaded_at  DATETIME(6),
    disposed_at  DATETIME(6),
    CONSTRAINT community_post_image_status_ck CHECK (status IN ('UPLOADING', 'UNATTACHED', 'ATTACHED', 'DISPOSABLE')),
    CONSTRAINT community_post_image_attached_ck CHECK ((status = 'ATTACHED') = (post_id IS NOT NULL)),
    FOREIGN KEY (post_id) REFERENCES community_post (id)
);
CREATE INDEX community_post_image_post_idx ON community_post_image (post_id, position);
CREATE INDEX community_post_image_cleanup_idx ON community_post_image (status, created_at);
CREATE INDEX community_post_image_uploader_idx ON community_post_image (uploader_id);

-- 관리자 삭제 기록 (§3.5, ADR 0012). 지운 본문·이미지는 남기지 않는다. 대상 작성자가 탈퇴해도 지우지 않는다.
CREATE TABLE community_admin_deletion (
    id                BINARY(16)  NOT NULL PRIMARY KEY,
    target_type       VARCHAR(10) NOT NULL,
    target_id         BINARY(16)  NOT NULL,
    target_author_id  BINARY(16)  NOT NULL,
    neighborhood_code VARCHAR(10) NOT NULL,
    admin_id          BINARY(16)  NOT NULL,
    reason            TEXT        NOT NULL,
    deleted_at        DATETIME(6) NOT NULL,
    retention_hold_until DATETIME(6),                  -- 분쟁·수사 등으로 1년 보유 기간 삭제를 미룰 때 그 기한
    CONSTRAINT community_admin_deletion_type_ck CHECK (target_type IN ('POST', 'COMMENT'))
);
CREATE INDEX community_admin_deletion_target_idx ON community_admin_deletion (target_type, target_id);
CREATE INDEX community_admin_deletion_retention_idx ON community_admin_deletion (deleted_at);

-- 게시물·작성자 신고. 운영자가 확인하고, 1년 뒤 지운다.
CREATE TABLE community_report (
    id               BINARY(16)    NOT NULL PRIMARY KEY,
    reporter_id      BINARY(16)    NOT NULL,
    target_type      VARCHAR(10)   NOT NULL,
    target_id        BINARY(16)    NOT NULL,
    target_author_id BINARY(16)    NOT NULL,
    reason           VARCHAR(20)   NOT NULL,
    body             VARCHAR(2000),                    -- 작성자가 지워도 확인할 수 있게 남기는 사본
    created_at       DATETIME(6)   NOT NULL,
    CONSTRAINT community_report_once_uk UNIQUE (reporter_id, target_id),
    CONSTRAINT community_report_type_ck CHECK (target_type IN ('POST', 'COMMENT')),
    CONSTRAINT community_report_reason_ck CHECK (reason IN ('ABUSE', 'ILLEGAL', 'SPAM', 'PRIVACY', 'USER', 'OTHER'))
);

-- 차단. 차단한 회원에게 상대의 글·댓글을 숨긴다.
CREATE TABLE community_block (
    id         BINARY(16)  NOT NULL PRIMARY KEY,
    blocker_id BINARY(16)  NOT NULL,
    blocked_id BINARY(16)  NOT NULL,
    created_at DATETIME(6) NOT NULL,
    CONSTRAINT community_block_once_uk UNIQUE (blocker_id, blocked_id)
);

-- ─────────────────────────────────────────────────────────────────────────────
-- notification 모듈 (docs/to-be/06-notification.md §3). 좌표는 저장하지 않는다(ADR 0009). 다른 모듈 테이블은 참조하지 않고 ID만 둔다.
-- ─────────────────────────────────────────────────────────────────────────────

-- 기기 (§3.1, ADR 0008). 기기 키는 SHA-256 해시만 보관한다.
-- 푸시 토큰은 인덱스 길이 한도(3072바이트)를 넘으므로 유일성은 토큰의 SHA-256 생성 컬럼으로 건다.
CREATE TABLE noti_device (
    id                BINARY(16)    NOT NULL PRIMARY KEY,
    key_hash          VARCHAR(64)   NOT NULL,
    platform          VARCHAR(10)   NOT NULL,             -- IOS / ANDROID
    push_token        VARCHAR(4096),                      -- 없을 수 있음(권한 요청 전)
    member_id         BINARY(16),                         -- 연결 회원(없으면 비회원 기기)
    neighborhood_code VARCHAR(10),                        -- 비회원 기기 현재 동네(FR-NOTI-05)
    guest_sensitivity VARCHAR(20)   NOT NULL,             -- 알림용 민감도(비회원 기기, 기본 NORMAL)
    comment_enabled   BOOLEAN       NOT NULL,             -- 기기 단위 구독: 댓글 알림(회원 연결 중에만 의미)
    os_permission     VARCHAR(10)   NOT NULL,             -- GRANTED / DENIED / UNKNOWN
    status            VARCHAR(10)   NOT NULL,             -- ACTIVE / SUSPENDED
    suspended_reason  VARCHAR(20),                        -- INVALID_TOKEN / STALE
    suspended_at      DATETIME(6),
    registered_at     DATETIME(6)   NOT NULL,
    last_confirmed_at DATETIME(6)   NOT NULL,
    push_token_hash   BINARY(32) AS (UNHEX(SHA2(push_token, 256))) VIRTUAL,
    CONSTRAINT noti_device_platform_ck CHECK (platform IN ('IOS', 'ANDROID')),
    CONSTRAINT noti_device_status_ck CHECK (status IN ('ACTIVE', 'SUSPENDED')),
    CONSTRAINT noti_device_permission_ck CHECK (os_permission IN ('GRANTED', 'DENIED', 'UNKNOWN'))
);
-- 같은 푸시 토큰은 기기 하나에만(BR-NOTI-03)
CREATE UNIQUE INDEX noti_device_push_token_uk ON noti_device (push_token_hash);
CREATE INDEX noti_device_member_idx ON noti_device (member_id);

-- 외출 시각 (FR-NOTI-17): 기기 단위 설정, 회원 연결·해제·탈퇴와 무관하게 남는다.
CREATE TABLE noti_departure_time (
    device_id      BINARY(16) NOT NULL,
    departure_time TIME       NOT NULL,
    PRIMARY KEY (device_id, departure_time),
    FOREIGN KEY (device_id) REFERENCES noti_device (id) ON DELETE CASCADE
);

-- 동네별 알림 구독 (§3.2). 세 종류가 모두 꺼진 구독은 저장하지 않는다.
CREATE TABLE noti_subscription (
    id                             BINARY(16)  NOT NULL PRIMARY KEY,
    device_id                      BINARY(16)  NOT NULL,
    target_type                    VARCHAR(20) NOT NULL,   -- FOLLOW_CURRENT / FIXED
    neighborhood_code              VARCHAR(10),            -- 지정 동네
    daily_enabled                  BOOLEAN     NOT NULL,
    precipitation_forecast_enabled BOOLEAN     NOT NULL,
    field_report_enabled           BOOLEAN     NOT NULL,
    consented_at                   DATETIME(6),            -- 수신 동의 근거(OS 권한 허용 중 처음 켠 시각, ADR 0013)
    created_at                     DATETIME(6) NOT NULL,
    updated_at                     DATETIME(6) NOT NULL,
    device_id_when_follow_current  BINARY(16) AS (CASE WHEN target_type = 'FOLLOW_CURRENT' THEN device_id END) VIRTUAL,
    device_id_when_fixed           BINARY(16) AS (CASE WHEN target_type = 'FIXED' THEN device_id END) VIRTUAL,
    CONSTRAINT noti_subscription_target_ck CHECK (
        (target_type = 'FIXED' AND neighborhood_code IS NOT NULL) OR (target_type = 'FOLLOW_CURRENT' AND neighborhood_code IS NULL)),
    CONSTRAINT noti_subscription_any_on_ck CHECK (daily_enabled OR precipitation_forecast_enabled OR field_report_enabled),
    FOREIGN KEY (device_id) REFERENCES noti_device (id) ON DELETE CASCADE
);
CREATE UNIQUE INDEX noti_subscription_follow_uk ON noti_subscription (device_id_when_follow_current);
CREATE UNIQUE INDEX noti_subscription_fixed_uk ON noti_subscription (device_id_when_fixed, neighborhood_code);

-- 정기 알림 시각 (구독 1개당 0~notification.daily.max-times개)
CREATE TABLE noti_daily_time (
    subscription_id BINARY(16) NOT NULL,
    alert_time      TIME       NOT NULL,
    PRIMARY KEY (subscription_id, alert_time),
    FOREIGN KEY (subscription_id) REFERENCES noti_subscription (id) ON DELETE CASCADE
);
CREATE INDEX noti_daily_time_time_idx ON noti_daily_time (alert_time);

-- 발송 기록 (§3.4). 발송 키 (종류, 회차 키, 실제 동네 또는 게시글, 기기)는 유일하다 — 다중 인스턴스·이벤트 재전달의 최종 중복 방지(BR-NOTI-10).
-- 회원 ID와 푸시 본문은 남기지 않는다. payload는 재시도·보류 중에만 들고 있다가 최종 상태가 되면 지운다.
CREATE TABLE noti_delivery (
    id              BINARY(16)  NOT NULL PRIMARY KEY,
    kind            VARCHAR(30) NOT NULL,   -- DAILY_WEATHER / PRECIPITATION_FORECAST / FIELD_REPORT_PRECIPITATION / COMMENT
    round_key       VARCHAR(64) NOT NULL,   -- 정기: 회차 시각, 이벤트: 이벤트 ID, 댓글: 댓글 ID
    target_key      VARCHAR(40) NOT NULL,   -- 동네 ID 또는 게시글 ID ('-' = 동네 미확인)
    device_id       BINARY(16)  NOT NULL,
    status          VARCHAR(20) NOT NULL,   -- RESERVED / SUCCEEDED / RETRY_WAIT / HELD / FAILED / SKIPPED
    skip_reason     VARCHAR(30),
    template_id     VARCHAR(40),
    attempts        INT         NOT NULL,
    last_response   VARCHAR(60),
    payload         TEXT,
    next_attempt_at DATETIME(6),
    deadline_at     DATETIME(6),
    lease_until     DATETIME(6),
    created_at      DATETIME(6) NOT NULL,
    updated_at      DATETIME(6) NOT NULL,
    CONSTRAINT noti_delivery_key_uk UNIQUE (kind, round_key, target_key, device_id),
    FOREIGN KEY (device_id) REFERENCES noti_device (id) ON DELETE CASCADE
);
-- 재시도·보류 대상: status IN ('RETRY_WAIT', 'HELD') AND next_attempt_at <= 지금
CREATE INDEX noti_delivery_due_idx ON noti_delivery (status, next_attempt_at);
CREATE INDEX noti_delivery_created_idx ON noti_delivery (created_at);

-- 쿨다운 (BR-NOTI-07): (종류, 동네 또는 게시글, 기기). 선점은 원자적 upsert, 최종 실패·생략이면 선점을 푼다.
CREATE TABLE noti_cooldown (
    kind       VARCHAR(30) NOT NULL,
    target_key VARCHAR(40) NOT NULL,
    device_id  BINARY(16)  NOT NULL,
    until      DATETIME(6) NOT NULL,
    holder     BINARY(16)  NOT NULL,   -- 선점한 발송 기록 ID
    PRIMARY KEY (kind, target_key, device_id),
    FOREIGN KEY (device_id) REFERENCES noti_device (id) ON DELETE CASCADE
);

-- 정기 날씨 알림 발송 회차 (FR-NOTI-09). 회차를 연 인스턴스만 계획한다(분산 락과 별개의 2차 장치).
CREATE TABLE noti_daily_round (
    round_at  DATETIME(6) NOT NULL PRIMARY KEY,
    opened_at DATETIME(6) NOT NULL,
    late      BOOLEAN     NOT NULL          -- max-delay를 넘겨 열려 발송하지 않은 회차
);

-- ─────────────────────────────────────────────────────────────────────────────
-- shared (공유 커널)
-- ─────────────────────────────────────────────────────────────────────────────

-- 트랜잭션 범위 잠금 칸 (shared.lock.TransactionLockStore). PostgreSQL pg_advisory_xact_lock을 대신한다.
-- 키를 칸 번호(0~4095)로 접어 그 행을 SELECT ... FOR UPDATE로 잡는다. 행 잠금이라 커밋·롤백 때 저절로 풀린다.
-- 칸을 미리 다 넣어 두므로 잠글 때 INSERT가 없다(새 키 INSERT끼리의 교착과 표가 커지는 것을 피한다).
CREATE TABLE shared_tx_lock (
    slot SMALLINT NOT NULL PRIMARY KEY
);
INSERT INTO shared_tx_lock (slot)
WITH d (n) AS (SELECT 0 UNION ALL SELECT 1 UNION ALL SELECT 2 UNION ALL SELECT 3 UNION ALL SELECT 4 UNION ALL SELECT 5
               UNION ALL SELECT 6 UNION ALL SELECT 7 UNION ALL SELECT 8 UNION ALL SELECT 9 UNION ALL SELECT 10
               UNION ALL SELECT 11 UNION ALL SELECT 12 UNION ALL SELECT 13 UNION ALL SELECT 14 UNION ALL SELECT 15)
SELECT a.n * 256 + b.n * 16 + c.n FROM d a CROSS JOIN d b CROSS JOIN d c;
