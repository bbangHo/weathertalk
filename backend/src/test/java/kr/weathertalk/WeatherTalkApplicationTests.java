package kr.weathertalk;

import static org.assertj.core.api.Assertions.assertThat;

import java.sql.Timestamp;
import java.time.Instant;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.JdbcTemplate;

@Import(TestcontainersConfiguration.class)
@SpringBootTest
class WeatherTalkApplicationTests {

	@Autowired
	JdbcTemplate jdbc;

	@Test
	void flywayAppliesEveryMigrationOnMysql() {
		Integer failed = jdbc.queryForObject("SELECT count(*) FROM flyway_schema_history WHERE success = 0", Integer.class);
		String latest = jdbc.queryForObject(
				"SELECT version FROM flyway_schema_history WHERE version IS NOT NULL ORDER BY installed_rank DESC LIMIT 1",
				String.class);
		assertThat(failed).isZero();
		assertThat(latest).isEqualTo("1");
		// 모듈별 마지막 표와 이벤트 발행 저장소(Spring Modulith가 기동 때 대문자 이름으로 만든다)
		assertThat(jdbc.queryForList("SELECT table_name FROM information_schema.tables WHERE table_schema = DATABASE()",
				String.class))
			.contains("member_external_unlink", "nbr_notification_subscription", "weather_precip_episode",
					"feeling_calibration_member", "community_admin_deletion", "community_report", "community_block", "noti_daily_round", "EVENT_PUBLICATION");
	}

	@Test
	void timesAreStoredAndReadAsUtc() {
		// 기준선의 약관 시행 시각은 UTC 문자열 '2025-12-31 15:00:00'(= 2026-01-01 00:00 KST)이다
		Timestamp effectiveAt = jdbc.queryForObject(
				"SELECT effective_at FROM member_terms WHERE kind = 'SERVICE' AND version = 1", Timestamp.class);
		assertThat(effectiveAt.toInstant()).isEqualTo(Instant.parse("2025-12-31T15:00:00Z"));
	}

	@Test
	void secondTermsVersionPointsToPublishedAndroidPages() {
		// 2026-12-18 00:00 KST 시행 = UTC 2026-12-17 15:00
		assertThat(jdbc.queryForList("SELECT kind, content_url, effective_at FROM member_terms WHERE version = 2 ORDER BY kind"))
			.extracting(row -> row.get("kind") + " " + row.get("content_url") + " " + row.get("effective_at"))
			.containsExactly("PRIVACY https://weather-talk.shop/legal/privacy-google 2026-12-17T15:00",
					"SERVICE https://weather-talk.shop/legal/terms-google 2026-12-17T15:00");
	}

}
