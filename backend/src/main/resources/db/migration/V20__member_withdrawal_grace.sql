-- 탈퇴 30일 유예: 신청하면 PENDING_WITHDRAWAL(닉네임·이메일·로그인 계정 유지), 기한이 지나면 WITHDRAWN.
-- PENDING_WITHDRAWAL 동안 withdrawn_at 은 신청 시각이다.
ALTER TABLE member_member DROP CONSTRAINT member_member_status_ck;
ALTER TABLE member_member ADD CONSTRAINT member_member_status_ck
    CHECK (status IN ('ACTIVE', 'PENDING_WITHDRAWAL', 'WITHDRAWN'));
ALTER TABLE member_member DROP CONSTRAINT member_member_withdrawn_ck;
ALTER TABLE member_member ADD CONSTRAINT member_member_withdrawn_ck
    CHECK (status <> 'WITHDRAWN' OR (nickname IS NULL AND email IS NULL));
