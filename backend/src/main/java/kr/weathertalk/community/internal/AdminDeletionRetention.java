package kr.weathertalk.community.internal;

import java.sql.Timestamp;
import java.time.Clock;
import java.time.ZonedDateTime;

import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

import net.javacrumbs.shedlock.spring.annotation.SchedulerLock;

@Component
@ConditionalOnProperty(name = "privacy.retention.enabled", havingValue = "true")
class AdminDeletionRetention {

	private final JdbcClient jdbc;
	private final Clock clock;

	AdminDeletionRetention(JdbcClient jdbc, Clock clock) {
		this.jdbc = jdbc;
		this.clock = clock;
	}

	@Scheduled(cron = "0 40 3 * * *", zone = "Asia/Seoul")
	@SchedulerLock(name = "community.admin-deletion-retention", lockAtMostFor = "PT30M")
	public void purge() {
		ZonedDateTime now = ZonedDateTime.now(clock);
		jdbc.sql("""
				DELETE FROM community_admin_deletion
				WHERE deleted_at <= :cutoff AND coalesce(retention_hold_until, :now) <= :now
				""").param("cutoff", Timestamp.from(now.minusYears(1).toInstant()))
			.param("now", Timestamp.from(now.toInstant()))
			.update();
		jdbc.sql("DELETE FROM community_report WHERE created_at <= :cutoff")
			.param("cutoff", Timestamp.from(now.minusYears(1).toInstant()))
			.update();
	}
}
