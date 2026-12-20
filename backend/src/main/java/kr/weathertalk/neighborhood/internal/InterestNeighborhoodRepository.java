package kr.weathertalk.neighborhood.internal;

import java.sql.Timestamp;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.stream.Collectors;

import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

import kr.weathertalk.shared.jdbc.UuidBytes;
import kr.weathertalk.shared.lock.TransactionLockStore;

/** 회원의 관심 동네(순서·별칭). */
@Repository
class InterestNeighborhoodRepository {

	private final JdbcClient jdbc;
	private final TransactionLockStore locks;

	InterestNeighborhoodRepository(JdbcClient jdbc, TransactionLockStore locks) {
		this.jdbc = jdbc;
		this.locks = locks;
	}

	/** 같은 회원의 변경을 트랜잭션 끝까지 한 줄로 세운다(최대 개수 유지). */
	void lock(UUID memberId) {
		locks.lock("nbr-interest:" + memberId);
	}

	/** 등록 순서대로 동네 코드. */
	List<String> codes(UUID memberId) {
		return jdbc
			.sql("SELECT neighborhood_code FROM nbr_interest_neighborhood WHERE member_id = :m ORDER BY position, registered_at")
			.param("m", UuidBytes.of(memberId))
			.query(String.class)
			.list();
	}

	void insert(UUID memberId, String code, int position, Instant now) {
		jdbc.sql("INSERT INTO nbr_interest_neighborhood (member_id, neighborhood_code, position, registered_at) "
				+ "VALUES (:m, :c, :p, :at)")
			.param("m", UuidBytes.of(memberId))
			.param("c", code)
			.param("p", position)
			.param("at", Timestamp.from(now))
			.update();
	}

	int delete(UUID memberId, String code) {
		return jdbc.sql("DELETE FROM nbr_interest_neighborhood WHERE member_id = :m AND neighborhood_code = :c")
			.param("m", UuidBytes.of(memberId))
			.param("c", code)
			.update();
	}

	void deleteByMember(UUID memberId) {
		jdbc.sql("DELETE FROM nbr_interest_neighborhood WHERE member_id = :m").param("m", UuidBytes.of(memberId)).update();
	}

	/** 주어진 순서대로 1부터 번호를 다시 매긴다. */
	void renumber(UUID memberId, List<String> ordered) {
		for (int i = 0; i < ordered.size(); i++) {
			jdbc.sql("UPDATE nbr_interest_neighborhood SET position = :p WHERE member_id = :m AND neighborhood_code = :c")
				.param("p", i + 1)
				.param("m", UuidBytes.of(memberId))
				.param("c", ordered.get(i))
				.update();
		}
	}

	/** @return 바뀐 행 수(관심 동네가 아니면 0) */
	int updateAlias(UUID memberId, String code, String alias) {
		return jdbc.sql("UPDATE nbr_interest_neighborhood SET alias = :a WHERE member_id = :m AND neighborhood_code = :c")
			.param("a", alias)
			.param("m", UuidBytes.of(memberId))
			.param("c", code)
			.update();
	}

	/** 동네 코드 → 별칭. 별칭이 없는 동네는 빠진다. */
	Map<String, String> aliases(UUID memberId) {
		return jdbc
			.sql("SELECT neighborhood_code, alias FROM nbr_interest_neighborhood WHERE member_id = :m AND alias IS NOT NULL")
			.param("m", UuidBytes.of(memberId))
			.query((rs, n) -> Map.entry(rs.getString(1), rs.getString(2)))
			.list()
			.stream()
			.collect(Collectors.toMap(Map.Entry::getKey, Map.Entry::getValue));
	}

}
