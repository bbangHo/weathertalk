package kr.weathertalk.community.internal;

import java.time.Clock;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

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

	private final ModerationRepository moderation;
	private final MemberApi memberApi;
	private final Clock clock;

	ModerationService(ModerationRepository moderation, MemberApi memberApi, Clock clock) {
		this.moderation = moderation;
		this.memberApi = memberApi;
		this.clock = clock;
	}

	/** 같은 대상을 다시 신고하면 처음 것만 남긴다. */
	@Transactional
	public void report(MemberId reporter, Target type, UUID targetId, Reason reason) {
		if (reason == null) {
			throw new DomainException(ErrorCode.INVALID_REQUEST, "신고 사유를 골라 주세요.");
		}
		ModerationRepository.Content content = othersContent(reporter, type, targetId);
		moderation.insertReport(reporter.value(), type.name(), targetId, content.authorId(), reason.name(),
				content.body(), clock.instant());
	}

	@Transactional
	public void block(MemberId blocker, Target type, UUID targetId) {
		moderation.insertBlock(blocker.value(), othersContent(blocker, type, targetId).authorId(), clock.instant());
	}

	@Transactional
	public void unblock(MemberId blocker, UUID blockId) {
		moderation.deleteBlock(blocker.value(), blockId);
	}

	/** 내가 차단한 이웃. 탈퇴(유예 포함)한 이웃은 목록에서 뺀다. */
	public List<Block> blocks(MemberId blocker) {
		List<ModerationRepository.BlockRow> rows = moderation.blocksOf(blocker.value());
		Map<MemberId, MemberProfile> profiles = rows.isEmpty() ? Map.of()
				: memberApi.findProfiles(rows.stream().map(r -> new MemberId(r.blockedId())).toList());
		return rows.stream().flatMap(r -> {
			MemberProfile profile = profiles.get(new MemberId(r.blockedId()));
			return profile == null || profile.withdrawn() ? java.util.stream.Stream.of()
					: java.util.stream.Stream.of(new Block(r.id(), profile.nickname()));
		}).toList();
	}

	Set<UUID> blockedBy(UUID blockerId) {
		return moderation.blockedBy(blockerId);
	}

	/** 탈퇴 확정: 그 회원이 한 신고와 양쪽 차단을 지운다. */
	void forget(UUID memberId) {
		moderation.forget(memberId);
	}

	private ModerationRepository.Content othersContent(MemberId me, Target type, UUID targetId) {
		ModerationRepository.Content content = moderation.content(type == Target.POST, targetId)
			.filter(c -> c.authorId() != null)
			.orElseThrow(() -> new DomainException(ErrorCode.NOT_FOUND, "삭제되었거나 없는 글이에요."));
		if (content.authorId().equals(me.value())
				|| content.authorId().equals(CommunityMemberWithdrawalCleaner.ANONYMOUS_AUTHOR)) {
			throw new DomainException(ErrorCode.INVALID_REQUEST, "신고하거나 차단할 수 없는 글이에요.");
		}
		return content;
	}

}
