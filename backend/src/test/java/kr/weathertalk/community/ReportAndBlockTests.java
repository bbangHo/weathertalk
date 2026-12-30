package kr.weathertalk.community;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.util.UUID;

import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.ResultActions;

import com.jayway.jsonpath.JsonPath;

import kr.weathertalk.AuthTestClient;
import kr.weathertalk.IntegrationTest;
import kr.weathertalk.neighborhood.NeighborhoodTestData;

/** 게시물·작성자 신고와 차단(Google Play 사용자 생성 콘텐츠 요건). */
@IntegrationTest
class ReportAndBlockTests extends CommunityTestBase {

	@Test
	void reportStoresTargetAuthorAndCopyOnce() throws Exception {
		AuthTestClient.Session author = member();
		AuthTestClient.Session reporter = member();
		UUID post = newPost(author, "신고할 글");

		report(reporter, "posts", post, "ABUSE").andExpect(status().isNoContent());
		report(reporter, "posts", post, "SPAM").andExpect(status().isNoContent());

		var row = jdbc.sql("SELECT reporter_id, target_type, target_author_id, reason, body FROM community_report "
				+ "WHERE target_id = :id").param("id", kr.weathertalk.shared.jdbc.UuidBytes.of(post)).query().singleRow();
		assertThat(kr.weathertalk.shared.jdbc.UuidBytes.from((byte[]) row.get("reporter_id"))).isEqualTo(reporter.memberId().value());
		assertThat(row.get("target_type")).isEqualTo("POST");
		assertThat(kr.weathertalk.shared.jdbc.UuidBytes.from((byte[]) row.get("target_author_id"))).isEqualTo(author.memberId().value());
		assertThat(row.get("reason")).isEqualTo("ABUSE");
		assertThat(row.get("body")).isEqualTo("신고할 글");
		report(author, "posts", post, "ABUSE").andExpect(status().isBadRequest());
	}

	@Test
	void blockHidesAuthorsPostsAndCommentsOnlyForBlockerAndCanBeUndone() throws Exception {
		AuthTestClient.Session blocked = member();
		AuthTestClient.Session me = member();
		AuthTestClient.Session other = member();
		UUID theirs = newPost(blocked, "차단할 이웃의 글");
		UUID mine = newPost(me, "내 글");
		UUID theirComment = commentId(comment(blocked, mine, "차단할 이웃의 댓글"));

		mvc.perform(auth(post("/api/v1/community/comments/{id}/block", theirComment), me)).andExpect(status().isNoContent());

		detail(me, theirs).andExpect(status().isNotFound());
		detail(me, mine).andExpect(status().isOk()).andExpect(jsonPath("$.comments.items.length()").value(0));
		feed(me, NeighborhoodTestData.N1, null, null).andExpect(jsonPath("$.items.length()").value(1));
		detail(other, theirs).andExpect(status().isOk());

		String list = body(mvc.perform(auth(get("/api/v1/members/me/blocks"), me)).andExpect(status().isOk())
			.andExpect(jsonPath("$.items.length()").value(1))
			.andExpect(jsonPath("$.items[0].nickname").isNotEmpty())
			.andExpect(jsonPath("$.items[0].memberId").doesNotExist()));
		String blockId = JsonPath.read(list, "$.items[0].blockId");
		mvc.perform(auth(delete("/api/v1/members/me/blocks/{id}", blockId), other)).andExpect(status().isNoContent());
		detail(me, theirs).andExpect(status().isNotFound());
		mvc.perform(auth(delete("/api/v1/members/me/blocks/{id}", blockId), me)).andExpect(status().isNoContent());
		detail(me, theirs).andExpect(status().isOk());

		mvc.perform(auth(post("/api/v1/community/posts/{id}/block", mine), me)).andExpect(status().isBadRequest());
	}

	@Test
	void finalWithdrawalRemovesBlocksAndReportsByThatMember() throws Exception {
		AuthTestClient.Session leaving = member();
		AuthTestClient.Session staying = member();
		UUID stayingPost = newPost(staying, "남는 글");
		UUID leavingPost = newPost(leaving, "떠날 글");
		report(leaving, "posts", stayingPost, "OTHER").andExpect(status().isNoContent());
		mvc.perform(auth(post("/api/v1/community/posts/{id}/block", leavingPost), staying)).andExpect(status().isNoContent());
		mvc.perform(auth(post("/api/v1/community/posts/{id}/block", stayingPost), leaving)).andExpect(status().isNoContent());

		mvc.perform(auth(delete("/api/v1/members/me"), leaving)).andExpect(status().isNoContent());

		org.awaitility.Awaitility.await().atMost(java.time.Duration.ofSeconds(10)).untilAsserted(() -> assertThat(jdbc
			.sql("SELECT (SELECT count(*) FROM community_block) + (SELECT count(*) FROM community_report "
					+ "WHERE reporter_id = :m)")
			.param("m", kr.weathertalk.shared.jdbc.UuidBytes.of(leaving.memberId().value()))
			.query(Integer.class)
			.single()).isZero());
	}

	private ResultActions report(AuthTestClient.Session session, String kind, UUID id, String reason) throws Exception {
		return mvc.perform(auth(post("/api/v1/community/" + kind + "/{id}/report", id), session)
			.contentType(MediaType.APPLICATION_JSON)
			.content("{\"reason\":\"" + reason + "\"}"));
	}

}
