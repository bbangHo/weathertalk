package kr.weathertalk.neighborhood.internal;

import java.sql.Timestamp;
import java.time.Instant;
import java.util.HashMap;
import java.util.Map;
import java.util.Optional;

import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

/** 동네별 알림 구독 수(nbr_notification_subscription). */
@Repository
class NotificationSubscriptionRepository {

	private final JdbcClient jdbc;

	NotificationSubscriptionRepository(JdbcClient jdbc) {
		this.jdbc = jdbc;
	}

	/** 그 동네의 구독 수를 읽고 행을 트랜잭션 끝까지 잠근다. 행이 없으면 비어 있다. */
	Optional<Integer> countForUpdate(String code) {
		return jdbc
			.sql("SELECT subscription_count FROM nbr_notification_subscription WHERE neighborhood_code = :code FOR UPDATE")
			.param("code", code)
			.query(Integer.class)
			.optional();
	}

	/** 구독 수에 delta를 더한다. 0 아래로는 내려가지 않는다. */
	void add(String code, int delta, Instant now) {
		jdbc.sql("""
				INSERT INTO nbr_notification_subscription (neighborhood_code, subscription_count, updated_at)
				VALUES (:code, GREATEST(0, :delta), :now) AS new
				ON DUPLICATE KEY UPDATE
				    subscription_count = GREATEST(0, nbr_notification_subscription.subscription_count + :delta),
				    updated_at = new.updated_at
				""").param("code", code).param("delta", delta).param("now", Timestamp.from(now)).update();
	}

	Map<String, Integer> counts() {
		Map<String, Integer> counts = new HashMap<>();
		jdbc.sql("SELECT neighborhood_code, subscription_count FROM nbr_notification_subscription")
			.query(rs -> {
				counts.put(rs.getString(1), rs.getInt(2));
			});
		return counts;
	}

	/** 구독 수를 count로 맞춘다. 없는 동네 코드면 아무것도 하지 않는다. */
	void set(String code, int count, Instant now) {
		jdbc.sql("""
				INSERT INTO nbr_notification_subscription (neighborhood_code, subscription_count, updated_at)
				SELECT code, :count, :now FROM nbr_neighborhood WHERE code = :code
				ON DUPLICATE KEY UPDATE subscription_count = :count, updated_at = :now
				""").param("code", code).param("count", count).param("now", Timestamp.from(now)).update();
	}

}
