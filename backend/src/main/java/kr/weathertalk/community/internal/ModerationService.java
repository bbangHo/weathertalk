package kr.weathertalk.community.internal;

import java.sql.Timestamp;
import java.time.Clock;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;

import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import kr.weathertalk.member.MemberApi;
import kr.weathertalk.member.MemberProfile;
import kr.weathertalk.shared.Ids.MemberId;
import kr.weathertalk.shared.error.DomainException;
import kr.weathertalk.shared.error.ErrorCode;

/** 게시물·작성자 신고와 차단. 앱은 회원 ID를 모르므로 대상은 게시글·댓글 ID로 받는다. */
@Service
public class ModerationService {

	public enum Target {

		POST, COMMENT

	}

	public enum Reason {

		ABUSE, ILLEGAL, SPAM, PRIVACY, USER, OTHER

	}

	public record Block(UUID blockId, String nickname) {
	}

	private record Content(UUID authorId, String body) {
	}

	private final JdbcClient jdbc;
	private final MemberApi memberApi;
	private final Clock clock;

	ModerationService(JdbcClient jdbc, MemberApi memberApi, Clock clock) {
		this.jdbc = jdbc;
		this.memberApi = memberApi;
		this.clock = clock;
	}

	/** 같은 대상을 다시 신고하면 처음 것만 남긴다. */
	@Transactional
	public void report(MemberId reporter, Target type, UUID targetId, Reason reason) {
		if (reason == null) {
			throw new DomainException(ErrorCode.INVALID_REQUEST, "신고 사유를 골라 주세요.");
		}
		Content content = othersContent(reporter, type, targetId);
		jdbc.sql("INSERT INTO community_report (id, reporter_id, target_type, target_id, target_author_id, reason, body, "
				+ "created_at) VALUES (:id, :reporter, :type, :target, :author, :reason, :body, :at) "
				+ "ON CONFLICT (reporter_id, target_id) DO NOTHING")
			.param("id", UUID.randomUUID())
			.param("reporter", reporter.value())
			.param("type", type.name())
			.param("target", targetId)
			.param("author", content.authorId())
			.param("reason", reason.name())
			.param("body", content.body())
			.param("at", now())
			.update();
	}

	@Transactional
	public void block(MemberId blocker, Target type, UUID targetId) {
		jdbc.sql("INSERT INTO community_block (id, blocker_id, blocked_id, created_at) VALUES (:id, :blocker, :blocked, :at) "
				+ "ON CONFLICT (blocker_id, blocked_id) DO NOTHING")
			.param("id", UUID.randomUUID())
			.param("blocker", blocker.value())
			.param("blocked", othersContent(blocker, type, targetId).authorId())
			.param("at", now())
			.update();
	}

	@Transactional
	public void unblock(MemberId blocker, UUID blockId) {
		jdbc.sql("DELETE FROM community_block WHERE id = :id AND blocker_id = :blocker")
			.param("id", blockId)
			.param("blocker", blocker.value())
			.update();
	}

	/** 내가 차단한 이웃. 탈퇴(유예 포함)한 이웃은 목록에서 뺀다. */
	public List<Block> blocks(MemberId blocker) {
		record Row(UUID id, UUID blockedId) {
		}
		List<Row> rows = jdbc.sql("SELECT id, blocked_id FROM community_block WHERE blocker_id = :m ORDER BY created_at DESC, id")
			.param("m", blocker.value())
			.query((rs, n) -> new Row(rs.getObject("id", UUID.class), rs.getObject("blocked_id", UUID.class)))
			.list();
		Map<MemberId, MemberProfile> profiles = rows.isEmpty() ? Map.of()
				: memberApi.findProfiles(rows.stream().map(r -> new MemberId(r.blockedId())).toList());
		return rows.stream().flatMap(r -> {
			MemberProfile profile = profiles.get(new MemberId(r.blockedId()));
			return profile == null || profile.withdrawn() ? java.util.stream.Stream.of()
					: java.util.stream.Stream.of(new Block(r.id(), profile.nickname()));
		}).toList();
	}

	Set<UUID> blockedBy(UUID blockerId) {
		return jdbc.sql("SELECT blocked_id FROM community_block WHERE blocker_id = :m")
			.param("m", blockerId)
			.query(UUID.class)
			.list()
			.stream()
			.collect(Collectors.toSet());
	}

	/** 탈퇴 확정: 그 회원이 한 신고와 양쪽 차단을 지운다. */
	void forget(UUID memberId) {
		jdbc.sql("DELETE FROM community_report WHERE reporter_id = :m").param("m", memberId).update();
		jdbc.sql("DELETE FROM community_block WHERE blocker_id = :m OR blocked_id = :m").param("m", memberId).update();
	}

	private Content othersContent(MemberId me, Target type, UUID targetId) {
		String table = type == Target.POST ? "community_post" : "community_comment";
		Content content = jdbc.sql("SELECT author_id, body FROM " + table + " WHERE id = :id")
			.param("id", targetId)
			.query((rs, n) -> new Content(rs.getObject("author_id", UUID.class), rs.getString("body")))
			.optional()
			.filter(c -> c.authorId() != null)
			.orElseThrow(() -> new DomainException(ErrorCode.NOT_FOUND, "삭제되었거나 없는 글이에요."));
		if (content.authorId().equals(me.value())
				|| content.authorId().equals(CommunityMemberWithdrawalCleaner.ANONYMOUS_AUTHOR)) {
			throw new DomainException(ErrorCode.INVALID_REQUEST, "신고하거나 차단할 수 없는 글이에요.");
		}
		return content;
	}

	private Timestamp now() {
		Instant now = clock.instant();
		return Timestamp.from(now);
	}

}
