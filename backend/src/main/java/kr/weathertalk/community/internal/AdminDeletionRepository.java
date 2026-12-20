package kr.weathertalk.community.internal;

import java.sql.Timestamp;
import java.time.Instant;
import java.util.UUID;

import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

import kr.weathertalk.shared.jdbc.UuidBytes;

/** 관리자 삭제 기록(community_admin_deletion, ADR 0012). 지운 본문·이미지는 남기지 않는다. */
@Repository
class AdminDeletionRepository {

	private final JdbcClient jdbc;

	AdminDeletionRepository(JdbcClient jdbc) {
		this.jdbc = jdbc;
	}

	void insert(String targetType, UUID targetId, UUID authorId, String neighborhoodCode, UUID adminId, String reason,
			Instant deletedAt) {
		jdbc.sql("INSERT INTO community_admin_deletion (id, target_type, target_id, target_author_id, neighborhood_code, "
				+ "admin_id, reason, deleted_at) VALUES (:id, :type, :target, :author, :nbr, :admin, :reason, :at)")
			.param("id", UuidBytes.of(UUID.randomUUID()))
			.param("type", targetType)
			.param("target", UuidBytes.of(targetId))
			.param("author", UuidBytes.of(authorId))
			.param("nbr", neighborhoodCode)
			.param("admin", UuidBytes.of(adminId))
			.param("reason", reason)
			.param("at", Timestamp.from(deletedAt))
			.update();
	}

}
