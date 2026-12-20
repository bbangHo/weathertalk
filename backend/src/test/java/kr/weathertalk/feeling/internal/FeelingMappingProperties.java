package kr.weathertalk.feeling.internal;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.Instant;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Map;
import java.util.Random;

import net.jqwik.api.Arbitraries;
import net.jqwik.api.Arbitrary;
import net.jqwik.api.Combinators;
import net.jqwik.api.ForAll;
import net.jqwik.api.Property;
import net.jqwik.api.Provide;
import net.jqwik.api.statistics.Statistics;

import kr.weathertalk.feeling.FeelingRecordSource;
import kr.weathertalk.feeling.MappingLayer;
import kr.weathertalk.member.TemperatureSensitivity;

/**
 * 체감 매핑 계산·검증(FeelingMappingCalculator) 속성 기반 테스트. 예시 기반 경계값은 FeelingMappingRulesTests에 있다.
 * <ul>
 * <li>셀 최소 표본: docs/to-be/04-feeling.md:237 — 가중치 합계가 min-samples 미만인 셀은 비운다.</li>
 * <li>버전 검증: docs/to-be/04-feeling.md:375-377 — 채운 셀(세부+축약) ≥ 1, 축약 셀 온도 단계 단조 비감소, 비운 비율 ≤
 * max-dropped-ratio.</li>
 * <li>순서 무관: 정책에 없음, 2026-11-29 사용자 결정.</li>
 * <li>가중 중앙값 동률 규칙(04-feeling.md:665)은 정책에 정함이 없어 검사하지 않는다.</li>
 * </ul>
 * min-samples·max-dropped-ratio는 값과 상관없이 성립해야 하는 규칙이라 운영값(30, 0.2)과 작은 값을 섞어 뽑는다 — 작은 값이어야 적은
 * 표본으로도 셀이 채워지고 단조성 위반이 생긴다. 구간·계절·피드백 가중치는 운영값(application.yml feeling.mapping)과 같다.
 */
class FeelingMappingProperties {

	static final Map<Season, List<Integer>> SEASONS = Map.of(Season.SPRING, List.of(3, 4, 5), Season.SUMMER,
			List.of(6, 7, 8), Season.AUTUMN, List.of(9, 10, 11), Season.WINTER, List.of(12, 1, 2));

	static final List<Instant> MOMENTS = List.of(Instant.parse("2026-04-13T00:00:00Z"),
			Instant.parse("2026-07-13T00:00:00Z"), Instant.parse("2026-10-13T00:00:00Z"));

	record Input(int minSamples, double maxDroppedRatio, List<MappingSample> samples) {
	}

	@Provide
	Arbitrary<Input> inputs() {
		Arbitrary<MappingSample> sample = Combinators
			.combine(Arbitraries.of(TemperatureSensitivity.class), Arbitraries.of(MOMENTS),
					Arbitraries.integers().between(1, 7), Arbitraries.integers().between(1, 5).injectNull(0.3),
					Arbitraries.integers().between(1, 3).injectNull(0.3), Arbitraries.of(FeelingRecordSource.class),
					// 5~25도: 기온 구간 10개 남짓에 몰리게 해 축약 셀끼리 단조성을 겨루게 한다
					Arbitraries.doubles().between(5, 25).ofScale(1), Arbitraries.doubles().between(0, 100).ofScale(0))
			.as((sensitivity, at, level, humidity, wind, source, temperature, humidityValue) -> new MappingSample(null,
					sensitivity, at, level, humidity, wind, source, temperature, humidityValue, 3.0));
		return Combinators
			.combine(Arbitraries.of(1, 2, 3, 30), Arbitraries.of(0.0, 0.2, 0.5, 1.0), sample.list().ofMaxSize(150))
			.as(Input::new);
	}

	static FeelingMappingCalculator.Result calculate(Input input, List<MappingSample> samples) {
		MappingSettings settings = new MappingSettings(-15, 35, 2, List.of(40, 70), List.of(2.0, 5.0), SEASONS,
				input.minSamples(), 0.5);
		FeelingMappingCalculator calculator = new FeelingMappingCalculator(settings, input.maxDroppedRatio());
		samples.forEach(calculator::add);
		return calculator.finish();
	}

	static long filledCells(List<MappingCell> cells) {
		return cells.stream()
			.filter(c -> c.key().layer() == MappingLayer.DETAIL || c.key().layer() == MappingLayer.COARSE)
			.count();
	}

	/** 04-feeling.md:237 — 결과의 모든 셀은 온도 가중 합 ≥ min-samples. */
	@Property(tries = 500)
	void 모든_셀은_온도_가중_합이_최소_표본_이상이다(@ForAll("inputs") Input input) {
		List<MappingCell> cells = calculate(input, input.samples()).cells();
		Statistics.label("셀 수").collect(cells.isEmpty() ? "0" : cells.size() < 10 ? "1~9" : "10+");
		assertThat(cells).allSatisfy(c -> assertThat(c.weightedCount()).isGreaterThanOrEqualTo(input.minSamples()));
	}

	/** 04-feeling.md:377 — 민감도마다 축약 셀은 기온 구간이 올라갈 때 온도 단계가 내려가지 않는다. */
	@Property(tries = 500)
	void 축약_셀은_기온_구간이_올라갈_때_온도_단계가_내려가지_않는다(@ForAll("inputs") Input input) {
		FeelingMappingCalculator.Result result = calculate(input, input.samples());
		Statistics.label("단조성 위반으로 비운 셀").collect(result.validation().droppedCoarseCells() > 0 ? "있음" : "없음");
		for (TemperatureSensitivity sensitivity : TemperatureSensitivity.values()) {
			List<Integer> levels = result.cells()
				.stream()
				.filter(c -> c.key().layer() == MappingLayer.COARSE && c.key().sensitivity() == sensitivity)
				.sorted((a, b) -> Integer.compare(a.key().temperatureBin(), b.key().temperatureBin()))
				.map(c -> c.temperature().level())
				.toList();
			assertThat(levels).isSorted();
		}
	}

	/**
	 * 04-feeling.md:375-377 — 통과면 채운 셀(세부+축약) ≥ 1이고 비운 비율 ≤ max-dropped-ratio. 채운 셀이 0이면 NO_FILLED_CELL,
	 * 비율 초과면 TOO_MANY_MONOTONICITY_VIOLATIONS로 거부한다.
	 */
	@Property(tries = 500)
	void 검증_통과와_거부_사유가_정책_조건과_같다(@ForAll("inputs") Input input) {
		FeelingMappingCalculator.Result result = calculate(input, input.samples());
		FeelingMappingCalculator.Validation v = result.validation();
		long filled = filledCells(result.cells());
		long coarseBefore = result.cells().stream().filter(c -> c.key().layer() == MappingLayer.COARSE).count()
				+ v.droppedCoarseCells();
		// 비운 비율 = 비운 축약 셀 / 검증 전 축약 셀
		assertThat(v.droppedRatio())
			.isEqualTo(coarseBefore == 0 ? 0.0 : (double) v.droppedCoarseCells() / coarseBefore);
		Statistics.label("검증").collect(v.passed() ? "통과" : v.rejectReason());
		if (filled == 0) {
			assertThat(v.passed()).isFalse();
			assertThat(v.rejectReason()).isEqualTo("NO_FILLED_CELL");
		}
		else if (v.droppedRatio() > input.maxDroppedRatio()) {
			assertThat(v.passed()).isFalse();
			assertThat(v.rejectReason()).isEqualTo("TOO_MANY_MONOTONICITY_VIOLATIONS");
		}
		else {
			assertThat(v.passed()).isTrue();
		}
		if (v.passed()) {
			assertThat(filled).isGreaterThanOrEqualTo(1);
			assertThat(v.droppedRatio()).isLessThanOrEqualTo(input.maxDroppedRatio());
		}
	}

	/** 사용자 결정(2026-11-29, 정책에 없음): 같은 표본이면 들어온 순서가 달라도 셀과 검증 결과가 같다. */
	@Property(tries = 500)
	void 표본이_들어온_순서가_달라도_결과가_같다(@ForAll("inputs") Input input, @ForAll Random random) {
		List<MappingSample> shuffled = new ArrayList<>(input.samples());
		Collections.shuffle(shuffled, random);
		assertThat(calculate(input, shuffled)).isEqualTo(calculate(input, input.samples()));
	}

}
