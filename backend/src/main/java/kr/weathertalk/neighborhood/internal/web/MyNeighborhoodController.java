package kr.weathertalk.neighborhood.internal.web;

import java.time.Instant;
import java.util.List;
import java.util.Map;

import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;

import com.fasterxml.jackson.annotation.JsonUnwrapped;

import kr.weathertalk.member.Requester;
import kr.weathertalk.neighborhood.CurrentNeighborhood;
import kr.weathertalk.neighborhood.InterestMergeResult;
import kr.weathertalk.neighborhood.Neighborhood;
import kr.weathertalk.neighborhood.internal.CurrentNeighborhoodService;
import kr.weathertalk.neighborhood.internal.InterestNeighborhoodService;
import kr.weathertalk.shared.Ids.NeighborhoodId;

/**
 * 회원의 현재 동네(FR-NBR-02·04)와 관심 동네(FR-NBR-05·06). 비회원은 같은 정보를 기기에 보관하므로 회원 전용이다.
 */
@RestController
class MyNeighborhoodController {

	/** @param neighborhood 현재 동네가 없으면 null — 정상 상태다(BR-NBR-10, legacy 01-#10). */
	record CurrentNeighborhoodResponse(NeighborhoodResponse neighborhood, Instant confirmedAt) {

		static CurrentNeighborhoodResponse from(CurrentNeighborhood current) {
			return new CurrentNeighborhoodResponse(NeighborhoodResponse.from(current.neighborhood()),
					current.confirmedAt());
		}

	}

	record NeighborhoodIdRequest(String neighborhoodId) {
	}

	record NeighborhoodIdsRequest(List<String> neighborhoodIds) {

		List<NeighborhoodId> ids() {
			return neighborhoodIds == null ? List.of() : neighborhoodIds.stream().map(NeighborhoodId::new).toList();
		}

	}

	/**
	 * 관심 동네 응답: 동네 응답 칸 그대로 + 이용자가 붙인 별칭(없으면 null).
	 */
	record InterestNeighborhoodResponse(@JsonUnwrapped NeighborhoodResponse neighborhood, String alias) {

		static List<InterestNeighborhoodResponse> from(List<Neighborhood> interests, Map<String, String> aliases) {
			return interests.stream()
				.map(n -> new InterestNeighborhoodResponse(NeighborhoodResponse.from(n),
						aliases.get(n.administrativeCode())))
				.toList();
		}

	}

	/** @param alias 비우거나 null이면 별칭을 없앤다 */
	record AliasRequest(String alias) {
	}

	/** @param aliases 기기에서 붙인 별칭(동네 ID → 별칭). 없어도 된다 */
	record MergeRequest(List<String> neighborhoodIds, Map<String, String> aliases) {

		List<NeighborhoodId> ids() {
			return neighborhoodIds == null ? List.of() : neighborhoodIds.stream().map(NeighborhoodId::new).toList();
		}

	}

	record MergeResponse(List<InterestNeighborhoodResponse> interests, List<String> skipped, List<String> discarded) {
	}

	private final CurrentNeighborhoodService currentService;
	private final InterestNeighborhoodService interestService;

	MyNeighborhoodController(CurrentNeighborhoodService currentService, InterestNeighborhoodService interestService) {
		this.currentService = currentService;
		this.interestService = interestService;
	}

	/**
	 * 사용자가 확인한 동네로 현재 동네 변경. 좌표 대신 앱이 기기 안에서 판정한 동네 ID를 받는다(ADR 0009).
	 * 없는 동네·폐지된 동네는 CURRENT_NEIGHBORHOOD_UNVERIFIED.
	 */
	@PutMapping("/api/v1/members/me/current-neighborhood")
	CurrentNeighborhoodResponse changeCurrent(Requester.Member member, @RequestBody NeighborhoodIdRequest request) {
		currentService.confirm(member.memberId(), new NeighborhoodId(request.neighborhoodId())).orElseThrow();
		return currentService.find(member.memberId()).map(CurrentNeighborhoodResponse::from).orElseThrow();
	}

	@GetMapping("/api/v1/members/me/current-neighborhood")
	CurrentNeighborhoodResponse current(Requester.Member member) {
		return currentService.find(member.memberId())
			.map(CurrentNeighborhoodResponse::from)
			.orElse(new CurrentNeighborhoodResponse(null, null));
	}

	@GetMapping("/api/v1/members/me/interest-neighborhoods")
	List<InterestNeighborhoodResponse> interests(Requester.Member member) {
		return withAliases(member, interestService.list(member.memberId()));
	}

	@PostMapping("/api/v1/members/me/interest-neighborhoods")
	List<InterestNeighborhoodResponse> addInterest(Requester.Member member, @RequestBody NeighborhoodIdRequest request) {
		return withAliases(member,
				interestService.add(member.memberId(), new NeighborhoodId(request.neighborhoodId())));
	}

	@DeleteMapping("/api/v1/members/me/interest-neighborhoods/{neighborhoodId}")
	List<InterestNeighborhoodResponse> removeInterest(Requester.Member member, @PathVariable String neighborhoodId) {
		return withAliases(member, interestService.remove(member.memberId(), new NeighborhoodId(neighborhoodId)));
	}

	@PutMapping("/api/v1/members/me/interest-neighborhoods/order")
	List<InterestNeighborhoodResponse> reorderInterests(Requester.Member member,
			@RequestBody NeighborhoodIdsRequest request) {
		return withAliases(member, interestService.reorder(member.memberId(), request.ids()));
	}

	/** 별칭 바꾸기·지우기. 등록하지 않은 동네면 NOT_FOUND, 길이 초과면 INVALID_REQUEST(alias=ALIAS_TOO_LONG). */
	@PutMapping("/api/v1/members/me/interest-neighborhoods/{neighborhoodId}/alias")
	List<InterestNeighborhoodResponse> renameInterest(Requester.Member member, @PathVariable String neighborhoodId,
			@RequestBody AliasRequest request) {
		return withAliases(member,
				interestService.rename(member.memberId(), new NeighborhoodId(neighborhoodId), request.alias()));
	}

	/** 가입·로그인 직후 기기 보관 관심 동네 이전 (FR-NBR-06). 기기에서 붙인 별칭도 함께 옮긴다. */
	@PostMapping("/api/v1/members/me/interest-neighborhoods/merge")
	MergeResponse mergeInterests(Requester.Member member, @RequestBody MergeRequest request) {
		InterestMergeResult result = interestService.merge(member.memberId(), request.ids(),
				request.aliases() == null ? Map.of() : request.aliases());
		return new MergeResponse(withAliases(member, result.interests()),
				result.skipped().stream().map(NeighborhoodId::value).toList(),
				result.discarded().stream().map(NeighborhoodId::value).toList());
	}

	private List<InterestNeighborhoodResponse> withAliases(Requester.Member member, List<Neighborhood> interests) {
		return InterestNeighborhoodResponse.from(interests, interestService.aliases(member.memberId()));
	}

}
