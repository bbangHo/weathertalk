package kr.weathertalk.member.internal;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;

import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

import kr.weathertalk.member.MemberWithdrawn;
import net.javacrumbs.shedlock.spring.annotation.SchedulerLock;

@Component
@ConditionalOnProperty(name = "privacy.retention.enabled", havingValue = "true")
class WithdrawnMemberRetention {

	private final WithdrawnMemberRetentionRepository repository;
	private final Clock clock;

	WithdrawnMemberRetention(WithdrawnMemberRetentionRepository repository, Clock clock) {
		this.repository = repository;
		this.clock = clock;
	}

	@Scheduled(cron = "0 35 3 * * *", zone = "Asia/Seoul")
	@SchedulerLock(name = "member.withdrawn-retention", lockAtMostFor = "PT30M")
	@Transactional
	public void purge() {
		Instant now = clock.instant();
		Instant cutoff = now.minus(Duration.ofDays(90));
		repository.deleteSessions(cutoff, now);
		repository.moveTermsAgreementsToEvidence(cutoff, now);
		repository.deleteMembers(cutoff, now);
		repository.deleteExpiredEvidence(now);
		repository.deleteCompletedEventPublications(MemberWithdrawn.class.getName(), cutoff, now);
	}
}
