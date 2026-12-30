package kr.weathertalk.community.internal;

import java.sql.Timestamp;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;

import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

import kr.weathertalk.shared.jdbc.UuidBytes;

/** 신고(community_report)와 차단(community_block). */
@Repository
class ModerationRepository {

	record BlockRow(UUID id, UUID blockedId) {
	}

	record Content(UUID authorId, String body) {
	}

	private final JdbcClient jdbc;

	ModerationRepository(JdbcClient jdbc) {
		this.jdbc = jdbc;
	}

	/** 같은 (신고자, 대상)이 이미 있으면 처음 것을 둔다. IGNORE는 NOT NULL·CHECK 오류까지 삼키므로 키 충돌만 무시한다. */
	void insertReport(UUID reporter, String type, UUID target, UUID author, String reason, String body, Instant at) {
		jdbc.sql("INSERT INTO community_report (id, reporter_id, target_type, target_id, target_author_id, reason, body, "
				+ "created_at) VALUES (:id, :reporter, :type, :target, :author, :reason, :body, :at) "
				+ "ON DUPLICATE KEY UPDATE id = community_report.id")
			.param("id", UuidBytes.of(UUID.randomUUID()))
			.param("reporter", UuidBytes.of(reporter))
			.param("type", type)
			.param("target", UuidBytes.of(target))
			.param("author", UuidBytes.of(author))
			.param("reason", reason)
			.param("body", body)
			.param("at", Timestamp.from(at))
			.update();
	}

	void insertBlock(UUID blocker, UUID blocked, Instant at) {
		jdbc.sql("INSERT INTO community_block (id, blocker_id, blocked_id, created_at) VALUES (:id, :blocker, :blocked, :at) "
				+ "ON DUPLICATE KEY UPDATE id = community_block.id")
			.param("id", UuidBytes.of(UUID.randomUUID()))
			.param("blocker", UuidBytes.of(blocker))
			.param("blocked", UuidBytes.of(blocked))
			.param("at", Timestamp.from(at))
			.update();
	}

	void deleteBlock(UUID blocker, UUID blockId) {
		jdbc.sql("DELETE FROM community_block WHERE id = :id AND blocker_id = :blocker")
			.param("id", UuidBytes.of(blockId))
			.param("blocker", UuidBytes.of(blocker))
			.update();
	}

	List<BlockRow> blocksOf(UUID blocker) {
		return jdbc.sql("SELECT id, blocked_id FROM community_block WHERE blocker_id = :m ORDER BY created_at DESC, id")
			.param("m", UuidBytes.of(blocker))
			.query((rs, n) -> new BlockRow(UuidBytes.read(rs, "id"), UuidBytes.read(rs, "blocked_id")))
			.list();
	}

	Set<UUID> blockedBy(UUID blocker) {
		return jdbc.sql("SELECT blocked_id FROM community_block WHERE blocker_id = :m")
			.param("m", UuidBytes.of(blocker))
			.query((rs, n) -> UuidBytes.read(rs, 1))
			.list()
			.stream()
			.collect(Collectors.toSet());
	}

	/** 탈퇴 확정: 그 회원이 한 신고와 양쪽 차단을 지운다. */
	void forget(UUID memberId) {
		jdbc.sql("DELETE FROM community_report WHERE reporter_id = :m").param("m", UuidBytes.of(memberId)).update();
		jdbc.sql("DELETE FROM community_block WHERE blocker_id = :m OR blocked_id = :m")
			.param("m", UuidBytes.of(memberId))
			.update();
	}

	void deleteReportsBefore(Instant cutoff) {
		jdbc.sql("DELETE FROM community_report WHERE created_at <= :cutoff")
			.param("cutoff", Timestamp.from(cutoff))
			.update();
	}

	/** 게시글·댓글의 작성자와 본문. 테이블 이름은 호출자가 고정 값으로만 넘긴다. */
	Optional<Content> content(boolean post, UUID targetId) {
		String table = post ? "community_post" : "community_comment";
		return jdbc.sql("SELECT author_id, body FROM " + table + " WHERE id = :id")
			.param("id", UuidBytes.of(targetId))
			.query((rs, n) -> new Content(UuidBytes.read(rs, "author_id"), rs.getString("body")))
			.optional();
	}

}
