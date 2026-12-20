package kr.weathertalk.notification.internal;

import java.sql.Timestamp;
import java.time.Instant;
import java.util.UUID;

import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Transactional;
import kr.weathertalk.shared.jdbc.UuidBytes;

/**
 * 쿨다운 (BR-NOTI-07): 날씨 이벤트 알림은 (종류, 실제 동네, 기기), 댓글 알림은 (종류, 게시글, 기기).
 * <p>
 * 확인과 기록을 upsert 한 문장으로 한다(선점) — 만료된 행만 덮어쓰므로 동시에 들어온 두 처리 중 하나만 이긴다(legacy 05-#7).
 * 발송이 성공하면 그 시각부터 쿨다운을 확정하고, 최종 실패·생략이면 선점을 푼다(실패에도 쿨다운이 걸리던 문제, legacy 05 확인 필요 9).
 */
@Repository
public class CooldownStore {

	private final JdbcClient jdbc;

	CooldownStore(JdbcClient jdbc) {
		this.jdbc = jdbc;
	}

	/** @return 선점했으면 참. 쿨다운 중이면 거짓 */
	@Transactional
	public boolean claim(NotificationKind kind, String targetKey, UUID deviceId, UUID holder, Instant now,
			Instant until) {
		// 없으면 넣고, 있으면 쿨다운이 끝난 것만 가져온다. holder를 먼저 바꾸므로 두 IF 모두 원래 until로 판정한다.
		// 이 문장이 행을 잠가 두므로 바로 뒤에 읽은 holder가 이번 선점 결과다(같은 트랜잭션이라 격리 수준과 무관하게 자기 쓰기를 본다).
		jdbc.sql("""
				INSERT INTO noti_cooldown (kind, target_key, device_id, until, holder)
				VALUES (:kind, :target, :device, :until, :holder) AS new
				ON DUPLICATE KEY UPDATE holder = IF(noti_cooldown.until <= :now, new.holder, noti_cooldown.holder),
				    until = IF(noti_cooldown.until <= :now, new.until, noti_cooldown.until)
				""")
			.param("kind", kind.name())
			.param("target", targetKey)
			.param("device", UuidBytes.of(deviceId))
			.param("until", Timestamp.from(until))
			.param("holder", UuidBytes.of(holder))
			.param("now", Timestamp.from(now))
			.update();
		return holder.equals(jdbc
			.sql("SELECT holder FROM noti_cooldown WHERE kind = :kind AND target_key = :target AND device_id = :device")
			.param("kind", kind.name())
			.param("target", targetKey)
			.param("device", UuidBytes.of(deviceId))
			.query((rs, n) -> UuidBytes.read(rs, 1))
			.single());
	}

	/** 발송 성공: 성공 시각부터 쿨다운 기간을 건다. */
	public void confirm(UUID holder, Instant until) {
		jdbc.sql("UPDATE noti_cooldown SET until = :until WHERE holder = :holder")
			.param("holder", UuidBytes.of(holder))
			.param("until", Timestamp.from(until))
			.update();
	}

	/** 최종 실패·생략: 선점을 푼다(이 발송이 잡은 것만). */
	public void release(UUID holder) {
		jdbc.sql("DELETE FROM noti_cooldown WHERE holder = :holder").param("holder", UuidBytes.of(holder)).update();
	}

	public void deleteExpired(Instant now) {
		jdbc.sql("DELETE FROM noti_cooldown WHERE until < :now").param("now", Timestamp.from(now)).update();
	}

}
