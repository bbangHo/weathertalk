package kr.weathertalk.community.internal;

import java.sql.Timestamp;
import java.time.Instant;
import java.util.UUID;

import org.springframework.dao.DuplicateKeyException;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;
import kr.weathertalk.shared.jdbc.UuidBytes;

/**
 * 좋아요 저장소 (community_like). (게시글, 회원) 기본 키로 1건을 보장한다(BR-COM-11, legacy 03-#10).
 * 지울 때는 이 행만 지운다 — 게시글·회원에 아무것도 전파하지 않는다(legacy 03-#9).
 */
@Repository
class LikeRepository {

	private final JdbcClient jdbc;

	LikeRepository(JdbcClient jdbc) {
		this.jdbc = jdbc;
	}

	/**
	 * 없을 때만 넣는다. 동시에 같은 요청이 와도 하나만 들어가고 나머지는 '이미 좋아요 상태'(0건)가 된다.
	 *
	 * @return 실제로 넣었으면 1
	 */
	int insertIfAbsent(UUID postId, UUID memberId, Instant at) {
		try {
			return jdbc.sql("INSERT INTO community_like (post_id, member_id, created_at) VALUES (:p, :m, :at)")
				.param("p", UuidBytes.of(postId))
				.param("m", UuidBytes.of(memberId))
				.param("at", Timestamp.from(at))
				.update();
		}
		catch (DuplicateKeyException e) {
			// 이미 좋아요 상태. INSERT IGNORE는 외래 키 위반(게시글 삭제)까지 삼켜서 쓰지 않는다 — 그건 호출자가 NOT_FOUND로 바꾼다
			return 0;
		}
	}

	int delete(UUID postId, UUID memberId) {
		return jdbc.sql("DELETE FROM community_like WHERE post_id = :p AND member_id = :m")
			.param("p", UuidBytes.of(postId))
			.param("m", UuidBytes.of(memberId))
			.update();
	}

	int deleteByMember(UUID memberId) {
		return jdbc.sql("DELETE FROM community_like WHERE member_id = :m").param("m", UuidBytes.of(memberId)).update();
	}

	/** 탈퇴 익명화: 개수는 남기고 회원과의 연결만 끊는다. 회원마다 새 ID라 (글, 회원) 기본키가 겹치지 않는다. */
	void anonymizeMember(UUID memberId) {
		jdbc.sql("UPDATE community_like SET member_id = :anon WHERE member_id = :m")
			.param("m", UuidBytes.of(memberId))
			.param("anon", UuidBytes.of(UUID.randomUUID()))
			.update();
	}

	int count(UUID postId) {
		return jdbc.sql("SELECT count(*) FROM community_like WHERE post_id = :p").param("p", UuidBytes.of(postId)).query(Integer.class).single();
	}

}
