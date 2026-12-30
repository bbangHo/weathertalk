package kr.weathertalk.notification.internal;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.LocalTime;
import java.util.Collection;
import java.util.List;
import java.util.UUID;

import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

import kr.weathertalk.member.TemperatureSensitivity;
import kr.weathertalk.notification.DevicePlatform;
import kr.weathertalk.notification.internal.SubscriptionStore.TargetType;
import kr.weathertalk.shared.jdbc.UuidBytes;

/** 발송 대상 후보 조회(BR-NOTI-16): 활성 기기 + OS 알림 권한 '거부' 아님 + 푸시 토큰 있음 + 해당 종류 on. 해석은 {@link Subscribers}가 한다. */
@Repository
class SubscriberStore {

	private static final String SELECT = """
			SELECT s.device_id, s.target_type, s.neighborhood_code AS fixed_code, d.member_id,
			       d.neighborhood_code AS device_code, d.guest_sensitivity, d.push_token, d.platform
			FROM noti_subscription s JOIN noti_device d ON d.id = s.device_id
			WHERE d.status = 'ACTIVE' AND d.os_permission <> 'DENIED' AND d.push_token IS NOT NULL
			""";

	private final JdbcClient jdbc;

	SubscriberStore(JdbcClient jdbc) {
		this.jdbc = jdbc;
	}

	/** 정기 날씨 알림 on이고 이 시각을 포함하는 구독. */
	List<Subscribers.Row> daily(LocalTime time) {
		return jdbc.sql(SELECT + """
				 AND s.daily_enabled AND EXISTS (SELECT 1 FROM noti_daily_time t WHERE t.subscription_id = s.id AND t.alert_time = :time)
				ORDER BY s.device_id
				""").param("time", time).query(SubscriberStore::map).list();
	}

	/** 그 종류가 on이고 해석된 동네가 이 동네일 수 있는 구독(회원의 현재 동네 따라가기는 해석 후 거른다). */
	List<Subscribers.Row> forNeighborhood(String enabledColumn, String code) {
		return jdbc.sql(SELECT + " AND s." + enabledColumn + """
				 AND ((s.target_type = 'FIXED' AND s.neighborhood_code = :code)
				   OR (s.target_type = 'FOLLOW_CURRENT' AND (d.member_id IS NOT NULL OR d.neighborhood_code = :code)))
				ORDER BY s.device_id
				""").param("code", code).query(SubscriberStore::map).list();
	}

	/** 댓글 알림 대상: 수신 회원에 연결된 활성 기기 중 댓글 알림 on. */
	List<Subscribers.Resolved> commentDevices(Collection<UUID> memberIds) {
		return jdbc.sql("""
				SELECT id, member_id, push_token, platform FROM noti_device
				WHERE member_id IN (:members) AND comment_enabled AND status = 'ACTIVE' AND os_permission <> 'DENIED'
				  AND push_token IS NOT NULL
				ORDER BY id
				""")
			.param("members", UuidBytes.of(memberIds))
			.query((rs, n) -> new Subscribers.Resolved(UuidBytes.read(rs, "id"), UuidBytes.read(rs, "member_id"), null,
					null, rs.getString("push_token"), DevicePlatform.valueOf(rs.getString("platform"))))
			.list();
	}

	private static Subscribers.Row map(ResultSet rs, int n) throws SQLException {
		return new Subscribers.Row(UuidBytes.read(rs, "device_id"), TargetType.valueOf(rs.getString("target_type")),
				rs.getString("fixed_code"), UuidBytes.read(rs, "member_id"), rs.getString("device_code"),
				TemperatureSensitivity.valueOf(rs.getString("guest_sensitivity")), rs.getString("push_token"),
				DevicePlatform.valueOf(rs.getString("platform")));
	}

}
