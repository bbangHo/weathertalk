package kr.weathertalk.member.internal;

import java.sql.Timestamp;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;

import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

import kr.weathertalk.member.MemberWithdrawn;
import net.javacrumbs.shedlock.spring.annotation.SchedulerLock;

@Component
@ConditionalOnProperty(name = "privacy.retention.enabled", havingValue = "true")
class WithdrawnMemberRetention {

	private final JdbcClient jdbc;
	private final Clock clock;

	WithdrawnMemberRetention(JdbcClient jdbc, Clock clock) {
		this.jdbc = jdbc;
		this.clock = clock;
	}

	@Scheduled(cron = "0 35 3 * * *", zone = "Asia/Seoul")
	@SchedulerLock(name = "member.withdrawn-retention", lockAtMostFor = "PT30M")
	@Transactional
	public void purge() {
		Instant now = clock.instant();
		Timestamp cutoff = Timestamp.from(now.minus(Duration.ofDays(90)));
		Timestamp runAt = Timestamp.from(now);
		jdbc.sql("""
				DELETE FROM member_login_session session USING member_member member
				WHERE session.member_id = member.id AND member.status = 'WITHDRAWN'
				  AND member.withdrawn_at <= :cutoff
				  AND coalesce(member.retention_hold_until, :now) <= :now
				""").param("cutoff", cutoff)
			.param("now", runAt)
			.update();
		jdbc.sql("""
				WITH moved AS (
				    DELETE FROM member_terms_agreement agreement USING member_member member
				    WHERE agreement.member_id = member.id AND member.status = 'WITHDRAWN'
				      AND member.withdrawn_at <= :cutoff
				      AND coalesce(member.retention_hold_until, :now) <= :now
				    RETURNING agreement.member_id, agreement.kind, agreement.version, agreement.agreed_at,
				        ((member.withdrawn_at AT TIME ZONE 'Asia/Seoul') + interval '1 year')
				            AT TIME ZONE 'Asia/Seoul' AS expires_at
				)
				INSERT INTO member_withdrawn_terms_evidence (member_id, kind, version, agreed_at, expires_at)
				SELECT member_id, kind, version, agreed_at, expires_at FROM moved WHERE expires_at > :now
				""").param("cutoff", cutoff)
			.param("now", runAt)
			.update();
		jdbc.sql("""
				DELETE FROM member_member member
				WHERE member.status = 'WITHDRAWN' AND member.withdrawn_at <= :cutoff
				  AND coalesce(member.retention_hold_until, :now) <= :now
				  AND NOT EXISTS (SELECT 1 FROM member_login_account WHERE member_id = member.id)
				  AND NOT EXISTS (SELECT 1 FROM member_login_session WHERE member_id = member.id)
				  AND NOT EXISTS (SELECT 1 FROM member_terms_agreement WHERE member_id = member.id)
				""").param("cutoff", cutoff)
			.param("now", runAt)
			.update();
		jdbc.sql("DELETE FROM member_withdrawn_terms_evidence WHERE expires_at <= :now")
			.param("now", runAt)
			.update();
		jdbc.sql("""
				DELETE FROM event_publication publication
				WHERE publication.event_type = :eventType AND publication.publication_date <= :cutoff
				  AND publication.completion_date IS NOT NULL
				  AND NOT EXISTS (SELECT 1 FROM member_member member WHERE member.status = 'WITHDRAWN'
				      AND member.retention_hold_until > :now
				      AND position(member.id::text IN publication.serialized_event) > 0)
				""").param("eventType", MemberWithdrawn.class.getName())
			.param("cutoff", cutoff)
			.param("now", runAt)
			.update();
	}
}
