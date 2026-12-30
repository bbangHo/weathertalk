package kr.weathertalk.community.internal;

import static org.assertj.core.api.Assertions.assertThat;

import java.sql.Timestamp;
import java.time.Duration;
import java.time.Instant;
import java.util.UUID;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.context.TestPropertySource;

import kr.weathertalk.IntegrationTest;
import kr.weathertalk.MutableClock;
import kr.weathertalk.shared.jdbc.UuidBytes;

/** 관리자 삭제 기록 보유 기간: 삭제 1년 뒤 지우되, 보관 기한(retention_hold_until)이 남은 기록은 둔다. */
@IntegrationTest
@TestPropertySource(properties = "privacy.retention.enabled=true")
class AdminDeletionRetentionTests {

	static final Instant NOW = Instant.parse("2026-10-13T00:15:00Z");

	@Autowired
	AdminDeletionRetention retention;

	@Autowired
	JdbcClient jdbc;

	@Autowired
	MutableClock clock;

	@AfterEach
	void resetClock() {
		clock.reset();
	}

	@Test
	void purgesRecordsOlderThanOneYearUnlessHeld() {
		clock.set(NOW);
		UUID expired = deletion(NOW.minus(Duration.ofDays(366)), null);
		UUID recent = deletion(NOW.minus(Duration.ofDays(364)), null);
		UUID held = deletion(NOW.minus(Duration.ofDays(366)), NOW.plus(Duration.ofDays(1)));

		retention.purge();

		assertThat(exists(expired)).isFalse();
		assertThat(exists(recent)).isTrue();
		assertThat(exists(held)).isTrue();
	}

	private UUID deletion(Instant deletedAt, Instant holdUntil) {
		UUID id = UUID.randomUUID();
		jdbc.sql("INSERT INTO community_admin_deletion (id, target_type, target_id, target_author_id, neighborhood_code, "
				+ "admin_id, reason, deleted_at, retention_hold_until) VALUES (:id, 'POST', :id, :id, '1111051500', :id, '사유', :at, :hold)")
			.param("id", UuidBytes.of(id))
			.param("at", Timestamp.from(deletedAt))
			.param("hold", holdUntil == null ? null : Timestamp.from(holdUntil), java.sql.Types.TIMESTAMP)
			.update();
		return id;
	}

	private boolean exists(UUID id) {
		return jdbc.sql("SELECT count(*) FROM community_admin_deletion WHERE id = :id")
			.param("id", UuidBytes.of(id))
			.query(Integer.class)
			.single() > 0;
	}

}
