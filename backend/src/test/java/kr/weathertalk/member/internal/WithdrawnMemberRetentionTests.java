package kr.weathertalk.member.internal;

import static org.assertj.core.api.Assertions.assertThat;

import java.sql.Timestamp;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.UUID;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.context.TestPropertySource;

import kr.weathertalk.IntegrationTest;
import kr.weathertalk.MutableClock;

@IntegrationTest
@TestPropertySource(properties = "privacy.retention.enabled=true")
class WithdrawnMemberRetentionTests {

	@Autowired
	WithdrawnMemberRetention retention;

	@Autowired
	JdbcClient jdbc;

	@Autowired
	MutableClock clock;

	/** 회원 번호가 담긴 처리 끝난 이벤트 기록은 종류와 상관없이 90일 뒤 지운다. */
	@Test
	void completedEventRecordsOfAnyTypeAreDeletedAfterNinetyDays() {
		clock.reset();
		Instant now = clock.instant();
		UUID old = insert("kr.weathertalk.community.CommentCreated", now.minus(Duration.ofDays(91)), now);
		UUID recent = insert("kr.weathertalk.community.CommentCreated", now.minus(Duration.ofDays(89)), now);
		UUID unfinished = insert("kr.weathertalk.community.CommentCreated", now.minus(Duration.ofDays(91)), null);

		retention.purge();

		List<UUID> left = jdbc.sql("SELECT id FROM event_publication WHERE id IN (:ids)")
			.param("ids", List.of(old, recent, unfinished))
			.query(UUID.class)
			.list();
		assertThat(left).containsExactlyInAnyOrder(recent, unfinished);
		jdbc.sql("DELETE FROM event_publication WHERE id IN (:ids)").param("ids", left).update();
	}

	private UUID insert(String type, Instant published, Instant completed) {
		UUID id = UUID.randomUUID();
		jdbc.sql("INSERT INTO event_publication (id, listener_id, event_type, serialized_event, publication_date, completion_date) "
				+ "VALUES (:id, 'test', :type, '{}', :published, :completed)")
			.param("id", id)
			.param("type", type)
			.param("published", Timestamp.from(published))
			.param("completed", completed == null ? null : Timestamp.from(completed), java.sql.Types.TIMESTAMP)
			.update();
		return id;
	}

}
