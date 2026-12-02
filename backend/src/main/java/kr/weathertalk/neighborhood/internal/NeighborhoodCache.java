package kr.weathertalk.neighborhood.internal;

import java.time.Duration;
import java.util.ArrayList;
import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.concurrent.ConcurrentHashMap;

import org.springframework.stereotype.Component;

import kr.weathertalk.neighborhood.Neighborhood;

/**
 * 다른 모듈에 주는 동네 조회의 메모리 캐시. 동네 기준 데이터는 데이터셋 적재 때만 바뀌는데, 날씨·체감 API가 부를 때마다 동네를 읽어
 * 홈 1건에 DB를 11번 쳤다.
 * <ul>
 * <li>없는 코드는 담지 않는다(요청이 아무 코드로나 메모리를 채우지 못하게). 담기는 항목 수는 동네 수가 상한이다.</li>
 * <li>같은 프로세스의 적재({@link kr.weathertalk.neighborhood.internal.dataset.NeighborhoodDatasetLoader})는 커밋 뒤 비운다.</li>
 * <li>운영 적재 명령은 별도 프로세스라 이 캐시를 비우지 못한다. 그래서 항목마다 {@link #TTL}이 지나면 다시 읽는다 —
 * 적재 뒤 폐지·이름 변경이 최대 TTL만큼 늦게 보인다.</li>
 * </ul>
 * 현재 동네 확정·관심 동네 저장처럼 쓰기 전 검증은 이 캐시를 쓰지 않고 저장소를 직접 읽는다.
 */
@Component
public class NeighborhoodCache {

	static final Duration TTL = Duration.ofMinutes(10);

	private record Entry(Neighborhood neighborhood, long expiresAtNanos) {

		boolean fresh(long nowNanos) {
			return expiresAtNanos - nowNanos > 0;
		}

	}

	private final ConcurrentHashMap<String, Entry> entries = new ConcurrentHashMap<>();

	private final NeighborhoodRepository repository;

	NeighborhoodCache(NeighborhoodRepository repository) {
		this.repository = repository;
	}

	Optional<Neighborhood> find(String code) {
		Entry entry = entries.get(code);
		if (entry != null && entry.fresh(System.nanoTime())) {
			return Optional.of(entry.neighborhood());
		}
		Optional<Neighborhood> found = repository.findById(code);
		found.ifPresent(this::put);
		return found;
	}

	/** 있는 동네만 돌려준다(순서 보장 없음). 캐시에 없는 코드만 한 번에 읽는다. */
	List<Neighborhood> findAll(Collection<String> codes) {
		long now = System.nanoTime();
		List<Neighborhood> result = new ArrayList<>(codes.size());
		List<String> misses = new ArrayList<>();
		for (String code : codes) {
			Entry entry = entries.get(code);
			if (entry != null && entry.fresh(now)) {
				result.add(entry.neighborhood());
			}
			else {
				misses.add(code);
			}
		}
		if (!misses.isEmpty()) {
			for (Neighborhood found : repository.findByIds(misses)) {
				put(found);
				result.add(found);
			}
		}
		return result;
	}

	/** 동네 데이터가 바뀌었을 때(적재 커밋 뒤) 비운다. */
	public void clear() {
		entries.clear();
	}

	private void put(Neighborhood neighborhood) {
		entries.put(neighborhood.id().value(), new Entry(neighborhood, System.nanoTime() + TTL.toNanos()));
	}

}
