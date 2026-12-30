package kr.weathertalk.community.internal.web;

import java.util.List;
import java.util.UUID;

import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import kr.weathertalk.community.internal.ModerationService;
import kr.weathertalk.community.internal.ModerationService.Target;
import kr.weathertalk.member.Requester;

/** 신고·차단 웹 API. 약관 재동의 전에도 할 수 있다. */
@RestController
class ModerationController {

	record ReportRequest(ModerationService.Reason reason) {
	}

	record BlocksResponse(List<ModerationService.Block> items) {
	}

	private final ModerationService moderation;

	ModerationController(ModerationService moderation) {
		this.moderation = moderation;
	}

	@PostMapping("/api/v1/community/posts/{postId}/report")
	@ResponseStatus(HttpStatus.NO_CONTENT)
	void reportPost(Requester.Member member, @PathVariable UUID postId, @RequestBody ReportRequest request) {
		moderation.report(member.memberId(), Target.POST, postId, request.reason());
	}

	@PostMapping("/api/v1/community/comments/{commentId}/report")
	@ResponseStatus(HttpStatus.NO_CONTENT)
	void reportComment(Requester.Member member, @PathVariable UUID commentId, @RequestBody ReportRequest request) {
		moderation.report(member.memberId(), Target.COMMENT, commentId, request.reason());
	}

	@PostMapping("/api/v1/community/posts/{postId}/block")
	@ResponseStatus(HttpStatus.NO_CONTENT)
	void blockPostAuthor(Requester.Member member, @PathVariable UUID postId) {
		moderation.block(member.memberId(), Target.POST, postId);
	}

	@PostMapping("/api/v1/community/comments/{commentId}/block")
	@ResponseStatus(HttpStatus.NO_CONTENT)
	void blockCommentAuthor(Requester.Member member, @PathVariable UUID commentId) {
		moderation.block(member.memberId(), Target.COMMENT, commentId);
	}

	@GetMapping("/api/v1/members/me/blocks")
	BlocksResponse blocks(Requester.Member member) {
		return new BlocksResponse(moderation.blocks(member.memberId()));
	}

	@DeleteMapping("/api/v1/members/me/blocks/{blockId}")
	@ResponseStatus(HttpStatus.NO_CONTENT)
	void unblock(Requester.Member member, @PathVariable UUID blockId) {
		moderation.unblock(member.memberId(), blockId);
	}

}
