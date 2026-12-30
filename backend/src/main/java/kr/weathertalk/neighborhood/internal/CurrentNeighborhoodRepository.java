package kr.weathertalk.neighborhood.internal;

import java.sql.Timestamp;
import java.time.Instant;
import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

import kr.weathertalk.shared.jdbc.UuidBytes;

/** 회원의 현재 동네(회원당 0~1행, 덮어쓰기). */
@Repository
class CurrentNeighborhoodRepository {

	record Row(UUID memberId, String code, Instant confirmedAt) {
	}

	private final JdbcClient jdbc;

	CurrentNeighborhoodRepository(JdbcClient jdbc) {
		this.jdbc = jdbc;
	}

	List<Row> findAll(Collection<UUID> memberIds) {
		return jdbc
			.sql("SELECT member_id, neighborhood_code, confirmed_at FROM nbr_current_neighborhood WHERE member_id IN (:ids)")
			.param("ids", UuidBytes.of(memberIds))
			.query((rs, n) -> new Row(UuidBytes.read(rs, "member_id"), rs.getString("neighborhood_code"),
					rs.getTimestamp("confirmed_at").toInstant()))
			.list();
	}

	/** 지금 동네 코드를 읽고 그 행을 트랜잭션 끝까지 잠근다. */
	Optional<String> findCodeForUpdate(UUID memberId) {
		return jdbc.sql("SELECT neighborhood_code FROM nbr_current_neighborhood WHERE member_id = :id FOR UPDATE")
			.param("id", UuidBytes.of(memberId))
			.query(String.class)
			.optional();
	}

	void save(UUID memberId, String code, Instant at) {
		jdbc.sql("INSERT INTO nbr_current_neighborhood (member_id, neighborhood_code, confirmed_at) VALUES (:id, :code, :at) "
				+ "AS new ON DUPLICATE KEY UPDATE neighborhood_code = new.neighborhood_code, confirmed_at = new.confirmed_at")
			.param("id", UuidBytes.of(memberId))
			.param("code", code)
			.param("at", Timestamp.from(at))
			.update();
	}

	void deleteByMember(UUID memberId) {
		jdbc.sql("DELETE FROM nbr_current_neighborhood WHERE member_id = :m").param("m", UuidBytes.of(memberId)).update();
	}

}
