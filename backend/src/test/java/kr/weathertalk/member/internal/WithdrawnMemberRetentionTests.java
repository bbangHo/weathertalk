package kr.weathertalk.member.internal;

import static org.assertj.core.api.Assertions.assertThat;

import java.sql.Timestamp;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.UUID;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.context.TestPropertySource;

import kr.weathertalk.IntegrationTest;
import kr.weathertalk.MutableClock;
import kr.weathertalk.member.MemberWithdrawn;
import kr.weathertalk.shared.jdbc.UuidBytes;

/** 탈퇴 회원 보유 기간: 탈퇴 90일 뒤 껍데기·세션을 지우고, 약관 동의 증빙만 탈퇴일(KST)로부터 1년 보관한다. */
@IntegrationTest
@TestPropertySource(properties = "privacy.retention.enabled=true")
class WithdrawnMemberRetentionTests {

	static final Instant NOW = Instant.parse("2026-10-13T00:15:00Z");

	@Autowired
	WithdrawnMemberRetention retention;

	@Autowired
	JdbcClient jdbc;

	@Autowired
	MutableClock clock;

	@AfterEach
	void resetClock() {
		clock.reset();
	}

	@Test
	void purgesExpiredWithdrawnMembersAndKeepsTermsEvidenceForOneYear() {
		clock.set(NOW);
		UUID expired = withdrawnMember(NOW.minus(Duration.ofDays(91)), null);
		UUID recent = withdrawnMember(NOW.minus(Duration.ofDays(89)), null);
		UUID held = withdrawnMember(NOW.minus(Duration.ofDays(91)), NOW.plus(Duration.ofDays(1)));
		UUID staleEvidence = UUID.randomUUID();
		jdbc.sql("INSERT INTO member_withdrawn_terms_evidence (member_id, kind, version, agreed_at, expires_at) "
				+ "VALUES (:id, 'SERVICE', 1, :at, :at)")
			.param("id", UuidBytes.of(staleEvidence))
			.param("at", Timestamp.from(NOW))
			.update();
		String expiredEvent = publication(expired);
		String heldEvent = publication(held);

		retention.purge();

		assertThat(memberCount(expired)).isZero();
		assertThat(count("member_login_session", expired)).isZero();
		assertThat(count("member_terms_agreement", expired)).isZero();
		// 2026-07-14 09:15 KST 탈퇴 → 2027-07-14 09:15 KST 만료
		assertThat(jdbc.sql("SELECT expires_at FROM member_withdrawn_terms_evidence WHERE member_id = :id")
			.param("id", UuidBytes.of(expired))
			.query(Timestamp.class)
			.single()
			.toInstant()).isEqualTo(Instant.parse("2027-07-14T00:15:00Z"));
		assertThat(count("member_withdrawn_terms_evidence", staleEvidence)).isZero();
		assertThat(memberCount(recent)).isOne();
		assertThat(count("member_terms_agreement", recent)).isOne();
		assertThat(memberCount(held)).isOne();
		assertThat(count("member_login_session", held)).isOne();
		assertThat(publicationExists(expiredEvent)).isFalse();
		assertThat(publicationExists(heldEvent)).isTrue();
	}

	private UUID withdrawnMember(Instant withdrawnAt, Instant holdUntil) {
		UUID id = UUID.randomUUID();
		Timestamp at = Timestamp.from(withdrawnAt);
		jdbc.sql("INSERT INTO member_member (id, status, temperature_sensitivity, joined_at, withdrawn_at, retention_hold_until) "
				+ "VALUES (:id, 'WITHDRAWN', 'NORMAL', :at, :at, :hold)")
			.param("id", UuidBytes.of(id))
			.param("at", at)
			.param("hold", holdUntil == null ? null : Timestamp.from(holdUntil), java.sql.Types.TIMESTAMP)
			.update();
		jdbc.sql("INSERT INTO member_login_session (id, member_id, status, generation, started_at, revoked_at) "
				+ "VALUES (:sid, :id, 'REVOKED', 1, :at, :at)")
			.param("sid", UuidBytes.of(UUID.randomUUID()))
			.param("id", UuidBytes.of(id))
			.param("at", at)
			.update();
		jdbc.sql("INSERT INTO member_terms_agreement (member_id, kind, version, agreed_at) VALUES (:id, 'SERVICE', 1, :at)")
			.param("id", UuidBytes.of(id))
			.param("at", at)
			.update();
		return id;
	}

	private String publication(UUID member) {
		String id = UUID.randomUUID().toString();
		jdbc.sql("INSERT INTO EVENT_PUBLICATION (id, listener_id, event_type, serialized_event, publication_date, completion_date) "
				+ "VALUES (:id, 'test.listener', :type, :event, :at, :at)")
			.param("id", id)
			.param("type", MemberWithdrawn.class.getName())
			.param("event", "{\"memberId\":{\"value\":\"" + member + "\"}}")
			.param("at", Timestamp.from(NOW.minus(Duration.ofDays(91))))
			.update();
		return id;
	}

	/** 회원 번호가 담긴 처리 끝난 이벤트 기록은 종류와 상관없이 90일 뒤 지운다. */
	@Test
	void completedEventRecordsOfAnyTypeAreDeletedAfterNinetyDays() {
		clock.reset();
		Instant now = clock.instant();
		String old = insert("kr.weathertalk.community.CommentCreated", now.minus(Duration.ofDays(91)), now);
		String recent = insert("kr.weathertalk.community.CommentCreated", now.minus(Duration.ofDays(89)), now);
		String unfinished = insert("kr.weathertalk.community.CommentCreated", now.minus(Duration.ofDays(91)), null);

		retention.purge();

		List<String> left = jdbc.sql("SELECT id FROM EVENT_PUBLICATION WHERE id IN (:ids)")
			.param("ids", List.of(old, recent, unfinished))
			.query(String.class)
			.list();
		assertThat(left).containsExactlyInAnyOrder(recent, unfinished);
		jdbc.sql("DELETE FROM EVENT_PUBLICATION WHERE id IN (:ids)").param("ids", left).update();
	}

	private String insert(String type, Instant published, Instant completed) {
		String id = UUID.randomUUID().toString();
		jdbc.sql("INSERT INTO EVENT_PUBLICATION (id, listener_id, event_type, serialized_event, publication_date, completion_date) "
				+ "VALUES (:id, 'test', :type, '{}', :published, :completed)")
			.param("id", id)
			.param("type", type)
			.param("published", Timestamp.from(published))
			.param("completed", completed == null ? null : Timestamp.from(completed), java.sql.Types.TIMESTAMP)
			.update();
		return id;
	}

	private boolean publicationExists(String id) {
		return jdbc.sql("SELECT count(*) FROM EVENT_PUBLICATION WHERE id = :id").param("id", id).query(Integer.class).single() > 0;
	}

	private int memberCount(UUID id) {
		return jdbc.sql("SELECT count(*) FROM member_member WHERE id = :id")
			.param("id", UuidBytes.of(id))
			.query(Integer.class)
			.single();
	}

	private int count(String table, UUID member) {
		return jdbc.sql("SELECT count(*) FROM " + table + " WHERE member_id = :id")
			.param("id", UuidBytes.of(member))
			.query(Integer.class)
			.single();
	}

}
