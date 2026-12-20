-- 약관 본문 공개(2026-12-18). V3의 자리표시(about:blank) 대신 공개 주소로 새 버전을 등록한다.
-- 앱 종류를 구분하지 않으므로 Android(Google Play)판으로 통일한다(사용자 결정 2026-12-20). 토스 미니앱판을 따로 둘 때 다시 나눈다.
-- 자리표시에 동의한 기존 회원은 본문을 본 적이 없으므로 중대 개정으로 두어 다시 동의를 받는다.
-- V16은 개인정보 보유 기간 작업이 쓰기로 해서 비워 둔다.
INSERT INTO member_terms (kind, version, title, required, major_revision, effective_at, content_url) VALUES
    ('SERVICE', 2, '서비스 이용약관', true, true, '2026-12-18 00:00:00+09', 'https://bbangho-server.duckdns.org/legal/terms-google'),
    ('PRIVACY', 2, '개인정보 처리방침', true, true, '2026-12-18 00:00:00+09', 'https://bbangho-server.duckdns.org/legal/privacy-google');
