package kr.weathertalk.notification.internal;

import java.sql.Timestamp;
import java.time.Instant;

import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

/** 정기 날씨 알림 발송 회차(noti_daily_round, FR-NOTI-09). 회차를 연 인스턴스만 계획한다. */
@Repository
class DailyRoundStore {

	private final JdbcClient jdbc;

	DailyRoundStore(JdbcClient jdbc) {
		this.jdbc = jdbc;
	}

	/** @return 이번에 열었으면 참. 다른 인스턴스가 이미 열었으면 거짓 */
	boolean open(Instant roundAt, Instant now, boolean late) {
		// 기본 키 충돌만 날 수 있는 문장(외래 키·CHECK 없음)이라 IGNORE로 건너뛴다
		return jdbc.sql("INSERT IGNORE INTO noti_daily_round (round_at, opened_at, late) VALUES (:round, :now, :late)")
			.param("round", Timestamp.from(roundAt))
			.param("now", Timestamp.from(now))
			.param("late", late)
			.update() == 1;
	}

}
