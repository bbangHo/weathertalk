package kr.weathertalk.neighborhood.internal;

import java.time.Clock;
import java.time.Instant;
import java.util.HashMap;
import java.util.Map;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

import kr.weathertalk.shared.Ids.NeighborhoodId;
import kr.weathertalk.shared.error.DomainException;
import kr.weathertalk.shared.error.ErrorCode;

/**
 * 알림 구독 동네 반영 (FR-NBR-10, BR-NBR-09). 동네별 알림 구독 수를 활성 사유로 보관한다. 구독의 종류·기기는 모른다.
 * 호출자(notification)의 트랜잭션에 함께 묶인다(구독 변경이 롤백되면 증감도 롤백).
 */
@Component
class NotificationSubscriptionCounter {

	private static final Logger log = LoggerFactory.getLogger(NotificationSubscriptionCounter.class);

	private final NeighborhoodRepository neighborhoods;
	private final NotificationSubscriptionRepository subscriptions;
	private final Clock clock;

	NotificationSubscriptionCounter(NeighborhoodRepository neighborhoods, NotificationSubscriptionRepository subscriptions,
			Clock clock) {
		this.neighborhoods = neighborhoods;
		this.subscriptions = subscriptions;
		this.clock = clock;
	}

	@Transactional
	public void apply(NeighborhoodId id, int delta) {
		if (delta == 0) {
			return;
		}
		if (neighborhoods.findById(id.value()).isEmpty()) {
			throw new DomainException(ErrorCode.NOT_FOUND, "없는 동네입니다.");
		}
		// 0 아래로는 내려가지 않는다. 어긋남은 notification의 대조 배치가 바로잡는다.
		int previous = subscriptions.countForUpdate(id.value()).orElse(0);
		subscriptions.add(id.value(), delta, clock.instant());
		if (previous + delta < 0) {
			log.warn("알림 구독 수가 0 아래로 내려가려 해 0에서 멈춤: neighborhood={}, before={}, delta={}", id.value(), previous,
					delta);
		}
	}

	@Transactional
	public int reconcile(Map<NeighborhoodId, Integer> counts) {
		Map<String, Integer> current = subscriptions.counts();
		Map<String, Integer> target = new HashMap<>();
		counts.forEach((id, count) -> {
			if (count != null && count > 0) {
				target.put(id.value(), count);
			}
		});
		Instant now = clock.instant();
		int changed = 0;
		for (Map.Entry<String, Integer> entry : current.entrySet()) {
			if (!target.containsKey(entry.getKey()) && entry.getValue() != 0) {
				subscriptions.set(entry.getKey(), 0, now);
				changed++;
			}
		}
		for (Map.Entry<String, Integer> entry : target.entrySet()) {
			if (!entry.getValue().equals(current.get(entry.getKey()))) {
				subscriptions.set(entry.getKey(), entry.getValue(), now);
				changed++;
			}
		}
		if (changed > 0) {
			log.info("알림 구독 동네 대조: {}개 동네의 구독 수를 바로잡음", changed);
		}
		return changed;
	}

}
