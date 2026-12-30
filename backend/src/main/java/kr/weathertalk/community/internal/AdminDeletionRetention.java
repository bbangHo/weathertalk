package kr.weathertalk.community.internal;

import java.time.Clock;
import java.time.ZonedDateTime;

import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

import net.javacrumbs.shedlock.spring.annotation.SchedulerLock;

@Component
@ConditionalOnProperty(name = "privacy.retention.enabled", havingValue = "true")
class AdminDeletionRetention {

	private final AdminDeletionRepository deletions;
	private final ModerationRepository reports;
	private final Clock clock;

	AdminDeletionRetention(AdminDeletionRepository deletions, ModerationRepository reports, Clock clock) {
		this.deletions = deletions;
		this.reports = reports;
		this.clock = clock;
	}

	@Scheduled(cron = "0 40 3 * * *", zone = "Asia/Seoul")
	@SchedulerLock(name = "community.admin-deletion-retention", lockAtMostFor = "PT30M")
	public void purge() {
		ZonedDateTime now = ZonedDateTime.now(clock);
		deletions.deleteExpired(now.minusYears(1).toInstant(), now.toInstant());
		reports.deleteReportsBefore(now.minusYears(1).toInstant());
	}
}
