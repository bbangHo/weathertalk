-- Keep the global version numbers and previously recorded agreements.
ALTER TABLE member_terms ADD COLUMN audience varchar(12) DEFAULT 'COMMON' NOT NULL;
ALTER TABLE member_terms ADD CONSTRAINT member_terms_audience_ck CHECK (audience IN ('COMMON', 'NATIVE', 'TOSS'));

-- The previously released v2 is common for existing clients. The Toss versions require new consent.
-- Set the finite effective date in a follow-up migration after the public documents are ready.
INSERT INTO member_terms (kind, version, title, required, major_revision, effective_at, content_url, audience) VALUES
    ('SERVICE', 3, '서비스 이용약관', true, true, 'infinity', 'https://bbangho-server.duckdns.org/legal/terms', 'TOSS'),
    ('PRIVACY', 3, '개인정보 처리방침', true, true, 'infinity', 'https://bbangho-server.duckdns.org/legal/privacy', 'TOSS');
