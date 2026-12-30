package kr.weathertalk.community;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.time.Duration;
import java.util.UUID;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.ResultActions;

import kr.weathertalk.AuthTestClient;
import kr.weathertalk.IntegrationTest;
import kr.weathertalk.member.internal.MemberAccountService;
import kr.weathertalk.member.provider.ProviderTestKeys;

/** 탈퇴 30일 유예: 그동안 숨기고, 다시 로그인해 복구할 수 있고, 지나면 영구 삭제한다. */
@IntegrationTest
@TestPropertySource(properties = "member.withdrawal.grace-period=30d")
class WithdrawalGraceTests extends CommunityTestBase {

	@Autowired
	MemberAccountService accounts;

	@Test
	void pendingMemberIsHiddenAndCanRestoreByLoggingInAgain() throws Exception {
		AuthTestClient.Session leaving = member();
		AuthTestClient.Session staying = member();
		UUID post = newPost(leaving, "떠날 회원의 글");

		withdraw(leaving);

		detail(staying, post).andExpect(status().isNotFound());
		mvc.perform(auth(delete("/api/v1/members/me"), leaving)).andExpect(status().isUnauthorized());
		login(leaving.providerUserId(), false).andExpect(status().isConflict())
			.andExpect(jsonPath("$.code").value("WITHDRAWAL_PENDING"));
		login(leaving.providerUserId(), true).andExpect(status().isOk())
			.andExpect(jsonPath("$.registered").value(true))
			.andExpect(jsonPath("$.member.memberId").value(leaving.memberId().value().toString()));
		detail(staying, post).andExpect(status().isOk());
	}

	@Test
	void pendingMemberIsDeletedOnlyAfterThirtyDays() throws Exception {
		AuthTestClient.Session leaving = member();
		UUID post = newPost(leaving, "떠날 회원의 글");
		withdraw(leaving);

		clock.advance(Duration.ofDays(29));
		accounts.finalizeWithdrawals();
		assertThat(memberStatus(leaving)).isEqualTo("PENDING_WITHDRAWAL");

		clock.advance(Duration.ofDays(2));
		accounts.finalizeWithdrawals();
		assertThat(memberStatus(leaving)).isEqualTo("WITHDRAWN");
		org.awaitility.Awaitility.await().atMost(Duration.ofSeconds(10)).untilAsserted(() -> assertThat(postCount(post)).isZero());
		login(leaving.providerUserId(), true).andExpect(status().isOk()).andExpect(jsonPath("$.registered").value(false));
	}

	@Test
	void kakaoUnlinkWhilePendingDeletesAtOnce() throws Exception {
		AuthTestClient.Session leaving = member();
		UUID post = newPost(leaving, "떠날 회원의 글");
		withdraw(leaving);
		String kakaoId = Long.toString(Math.abs(UUID.randomUUID().getMostSignificantBits() % 1_000_000_000L));
		jdbc.sql("UPDATE member_login_account SET provider = 'KAKAO', provider_user_id = :k WHERE member_id = :m")
			.param("k", kakaoId)
			.param("m", kr.weathertalk.shared.jdbc.UuidBytes.of(leaving.memberId().value()))
			.update();

		mvc.perform(post("/api/v1/webhooks/kakao/unlink")
			.header(HttpHeaders.AUTHORIZATION, "KakaoAK " + ProviderTestKeys.KAKAO_ADMIN_KEY)
			.param("app_id", ProviderTestKeys.KAKAO_APP_ID)
			.param("user_id", kakaoId)
			.param("referrer_type", "UNLINK_FROM_APPS")).andExpect(status().isOk());

		assertThat(memberStatus(leaving)).isEqualTo("WITHDRAWN");
		org.awaitility.Awaitility.await().atMost(Duration.ofSeconds(10)).untilAsserted(() -> assertThat(postCount(post)).isZero());
	}

	private void withdraw(AuthTestClient.Session session) throws Exception {
		mvc.perform(auth(delete("/api/v1/members/me"), session)).andExpect(status().isNoContent());
	}

	private ResultActions login(String providerUserId, boolean restore) throws Exception {
		return mvc.perform(post("/api/v1/dev/login").contentType(MediaType.APPLICATION_JSON)
			.content("{\"providerUserId\":\"" + providerUserId + "\",\"restore\":" + restore + "}"));
	}

	private String memberStatus(AuthTestClient.Session session) {
		return jdbc.sql("SELECT status FROM member_member WHERE id = :id")
			.param("id", kr.weathertalk.shared.jdbc.UuidBytes.of(session.memberId().value()))
			.query(String.class)
			.single();
	}

	private int postCount(UUID post) {
		return jdbc.sql("SELECT count(*) FROM community_post WHERE id = :id").param("id", kr.weathertalk.shared.jdbc.UuidBytes.of(post)).query(Integer.class).single();
	}

}
