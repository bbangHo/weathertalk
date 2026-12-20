package kr.weathertalk.member.internal;

import java.sql.Timestamp;
import java.time.Instant;

import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

/**
 * 탈퇴 회원 보유 기간 정리 SQL. 기한(cutoff)보다 먼저 탈퇴했고 보관 기한(retention_hold_until)이 지난 회원이 대상이다.
 * 호출하는 쪽이 한 트랜잭션으로 묶는다(증빙 옮기기 = 복사 후 삭제).
 */
@Repository
class WithdrawnMemberRetentionRepository {

	private static final String EXPIRED = " m.status = 'WITHDRAWN' AND m.withdrawn_at <= :cutoff"
			+ " AND COALESCE(m.retention_hold_until, :now) <= :now ";

	private final JdbcClient jdbc;

	WithdrawnMemberRetentionRepository(JdbcClient jdbc) {
		this.jdbc = jdbc;
	}

	void deleteSessions(Instant cutoff, Instant now) {
		jdbc.sql("DELETE s FROM member_login_session s JOIN member_member m ON m.id = s.member_id WHERE " + EXPIRED)
			.param("cutoff", Timestamp.from(cutoff))
			.param("now", Timestamp.from(now))
			.update();
	}

	/** 약관 동의를 증빙 표로 옮긴다. 만료는 탈퇴일(KST 달력)로부터 1년이고, 이미 지난 증빙은 옮기지 않고 지운다. */
	void moveTermsAgreementsToEvidence(Instant cutoff, Instant now) {
		jdbc.sql("""
				INSERT INTO member_withdrawn_terms_evidence (member_id, kind, version, agreed_at, expires_at)
				SELECT member_id, kind, version, agreed_at, expires_at FROM (
				    SELECT a.member_id, a.kind, a.version, a.agreed_at,
				           CONVERT_TZ(CONVERT_TZ(m.withdrawn_at, '+00:00', '+09:00') + INTERVAL 1 YEAR, '+09:00', '+00:00') AS expires_at
				    FROM member_terms_agreement a JOIN member_member m ON m.id = a.member_id
				    WHERE %s
				) moved WHERE expires_at > :now
				""".formatted(EXPIRED))
			.param("cutoff", Timestamp.from(cutoff))
			.param("now", Timestamp.from(now))
			.update();
		jdbc.sql("DELETE a FROM member_terms_agreement a JOIN member_member m ON m.id = a.member_id WHERE " + EXPIRED)
			.param("cutoff", Timestamp.from(cutoff))
			.param("now", Timestamp.from(now))
			.update();
	}

	void deleteMembers(Instant cutoff, Instant now) {
		jdbc.sql("""
				DELETE m FROM member_member m WHERE %s
				  AND NOT EXISTS (SELECT 1 FROM member_login_account WHERE member_id = m.id)
				  AND NOT EXISTS (SELECT 1 FROM member_login_session WHERE member_id = m.id)
				  AND NOT EXISTS (SELECT 1 FROM member_terms_agreement WHERE member_id = m.id)
				""".formatted(EXPIRED))
			.param("cutoff", Timestamp.from(cutoff))
			.param("now", Timestamp.from(now))
			.update();
	}

	void deleteExpiredEvidence(Instant now) {
		jdbc.sql("DELETE FROM member_withdrawn_terms_evidence WHERE expires_at <= :now")
			.param("now", Timestamp.from(now))
			.update();
	}

	/** 처리가 끝난 탈퇴 이벤트 발행 기록. 보관 기한이 남은 회원의 이벤트는 남긴다(직렬화된 본문에 회원 ID 문자열이 들어 있다). */
	void deleteCompletedEventPublications(String eventType, Instant cutoff, Instant now) {
		jdbc.sql("""
				DELETE FROM EVENT_PUBLICATION
				WHERE event_type = :eventType AND publication_date <= :cutoff AND completion_date IS NOT NULL
				  AND NOT EXISTS (SELECT 1 FROM member_member m WHERE m.status = 'WITHDRAWN'
				      AND m.retention_hold_until > :now
				      AND LOCATE(BIN_TO_UUID(m.id), EVENT_PUBLICATION.serialized_event) > 0)
				""")
			.param("eventType", eventType)
			.param("cutoff", Timestamp.from(cutoff))
			.param("now", Timestamp.from(now))
			.update();
	}

}
