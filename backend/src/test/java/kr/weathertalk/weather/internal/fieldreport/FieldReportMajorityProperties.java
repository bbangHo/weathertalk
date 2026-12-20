package kr.weathertalk.weather.internal.fieldreport;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.Instant;
import java.util.ArrayList;
import java.util.Collections;
import java.util.EnumMap;
import java.util.List;
import java.util.Map;
import java.util.Random;
import java.util.UUID;

import net.jqwik.api.Arbitraries;
import net.jqwik.api.Arbitrary;
import net.jqwik.api.Assume;
import net.jqwik.api.Combinators;
import net.jqwik.api.ForAll;
import net.jqwik.api.Property;
import net.jqwik.api.Provide;
import net.jqwik.api.Tuple;
import net.jqwik.api.statistics.Statistics;

import kr.weathertalk.weather.FieldReportAxis;
import kr.weathertalk.weather.FieldReportKind;
import kr.weathertalk.weather.internal.fieldreport.FieldReportRepository.StoredFieldReport;

/**
 * 다수 의견(BR-WEA-18) 속성 기반 테스트. 예시 기반 경계값(3/5 성립 등)은 ForecastDivergenceTests에 있다.
 * <ul>
 * <li>규칙: docs/to-be/03-weather.md:467 — 제보자 수 ≥ min-reports 그리고 다수 종류 비율 ≥ min-share일 때만 성립.</li>
 * <li>값: docs/to-be/03-weather.md:611-612 — min-reports 3명, min-share 60%. 비율 비교는 3/5 = 60%를 성립으로 본다(:695).</li>
 * <li>순서 무관·한 표 더해도 유지: 정책에 없음, 2026-11-29 사용자 결정.</li>
 * </ul>
 */
class FieldReportMajorityProperties {

	static final int MIN_REPORTS = 3; // 03-weather.md:611

	static final double MIN_SHARE = 0.6; // 03-weather.md:612

	static final Instant BASE = Instant.parse("2026-11-29T00:00:00Z");

	static final List<UUID> MEMBERS = List.of(new UUID(0, 1), new UUID(0, 2), new UUID(0, 3), new UUID(0, 4),
			new UUID(0, 5), new UUID(0, 6), new UUID(0, 7));

	/**
	 * 하늘·강수 축 종류만(다수 의견은 축마다 따로 판정한다, 03-weather.md:467 "한 축의"). 비를 자주 뽑아 비율이 60% 언저리에 걸리는
	 * 묶음이 많이 나오게 한다.
	 */
	@Provide
	Arbitrary<FieldReportKind> skyKind() {
		return Arbitraries.frequency(Tuple.of(6, FieldReportKind.RAIN), Tuple.of(2, FieldReportKind.SNOW),
				Tuple.of(1, FieldReportKind.OVERCAST), Tuple.of(1, FieldReportKind.CLEAR));
	}

	/** 제보자마다 종류 하나(회원별 최신 1건으로 줄인 뒤의 모습). */
	@Provide
	Arbitrary<List<FieldReportKind>> votes() {
		return skyKind().list().ofMaxSize(30);
	}

	@Provide
	Arbitrary<List<FieldReportKind>> tooFewVotes() {
		return skyKind().list().ofMaxSize(MIN_REPORTS - 1);
	}

	/**
	 * 같은 축 유효 제보 묶음. 한 회원이 여러 건 낼 수 있고(회원 ID 7개 중 하나, 없으면 탈퇴 회원), 제보 시각은 서로 다르다 — 같은 회원·같은 축
	 * 제보가 같은 시각에 둘 생기는 일은 없다(min-interval 안 재제보는 대체, FieldReportWriter.java:64).
	 */
	@Provide
	Arbitrary<List<StoredFieldReport>> reports() {
		Arbitrary<StoredFieldReport> one = Combinators
			.combine(Arbitraries.integers().between(0, MEMBERS.size()), skyKind(),
					Arbitraries.integers().between(0, 3600))
			.as((who, kind, second) -> new StoredFieldReport(new UUID(1, second), "1111051500",
					who == MEMBERS.size() ? null : MEMBERS.get(who), FieldReportAxis.SKY_PRECIPITATION, kind,
					BASE.plusSeconds(second), null, null));
		return one.list().ofMaxSize(40).uniqueElements(StoredFieldReport::reportedAt);
	}

	static FieldReportKind majority(List<FieldReportKind> votes) {
		Map<FieldReportKind, Integer> counts = new EnumMap<>(FieldReportKind.class);
		votes.forEach(kind -> counts.merge(kind, 1, Integer::sum));
		return FieldReportAggregator.majority(counts, votes.size(), MIN_REPORTS, MIN_SHARE);
	}

	/** 집계 경로 그대로: 회원별 최신 1건으로 줄이고(FieldReportAggregator.latestPerReporter) 다수 의견을 판정한다. */
	static FieldReportKind majorityOfReports(List<StoredFieldReport> reports) {
		return majority(FieldReportAggregator.latestPerReporter(reports, FieldReportAxis.SKY_PRECIPITATION)
			.stream()
			.map(StoredFieldReport::kind)
			.toList());
	}

	/** 03-weather.md:467 — 제보자 수가 min-reports 미만이면 성립하지 않는다. */
	@Property(tries = 1000)
	void 제보자가_최소_수보다_적으면_다수_의견이_없다(@ForAll("tooFewVotes") List<FieldReportKind> votes) {
		assertThat(majority(votes)).isNull();
	}

	/** 03-weather.md:467, :612, :695 — 결과가 있으면 그 종류 비율 ≥ 60%. 부동소수 대신 정수로 비교한다(개수 × 5 ≥ 제보자 수 × 3). */
	@Property(tries = 1000)
	void 다수_의견이_있으면_그_종류_비율이_60퍼센트_이상이다(@ForAll("votes") List<FieldReportKind> votes) {
		FieldReportKind result = majority(votes);
		Statistics.label("다수 의견").collect(result == null ? "없음" : "있음");
		if (result != null) {
			long count = votes.stream().filter(kind -> kind == result).count();
			assertThat(votes).hasSizeGreaterThanOrEqualTo(MIN_REPORTS);
			assertThat(count * 5).isGreaterThanOrEqualTo(votes.size() * 3L);
		}
	}

	/** 03-weather.md:467, :695 — 제보자 ≥ 3이고 한 종류 비율 ≥ 60%면(3/5 = 60% 포함) 그 종류가 다수 의견이다. */
	@Property(tries = 1000)
	void 제보자가_3명_이상이고_비율이_60퍼센트_이상인_종류가_다수_의견이다(@ForAll("votes") List<FieldReportKind> votes) {
		for (FieldReportKind kind : FieldReportKind.values()) {
			long count = votes.stream().filter(k -> k == kind).count();
			if (votes.size() >= MIN_REPORTS && count * 5 >= votes.size() * 3L) {
				Statistics.label("경계").collect(count * 5 == votes.size() * 3L ? "정확히 60%" : "60% 초과");
				assertThat(majority(votes)).isEqualTo(kind);
			}
		}
	}

	/** 사용자 결정(2026-11-29, 정책에 없음): 같은 제보 묶음이면 들어온 순서가 달라도 결과가 같다. */
	@Property(tries = 1000)
	void 제보가_들어온_순서가_달라도_다수_의견이_같다(@ForAll("reports") List<StoredFieldReport> reports,
			@ForAll Random random) {
		List<StoredFieldReport> shuffled = new ArrayList<>(reports);
		Collections.shuffle(shuffled, random);
		FieldReportKind expected = majorityOfReports(reports);
		Statistics.label("다수 의견").collect(expected == null ? "없음" : "있음");
		assertThat(majorityOfReports(shuffled)).isEqualTo(expected);
	}

	/** 사용자 결정(2026-11-29, 정책에 없음): 다수 의견이 X일 때 X 제보가 한 건 더 들어와도 다수 의견은 X다. */
	@Property(tries = 1000, maxDiscardRatio = 20)
	void 다수_의견과_같은_제보가_한_건_더_들어와도_다수_의견이_유지된다(@ForAll("votes") List<FieldReportKind> votes) {
		FieldReportKind result = majority(votes);
		Assume.that(result != null);
		List<FieldReportKind> plusOne = new ArrayList<>(votes);
		plusOne.add(result);
		assertThat(majority(plusOne)).isEqualTo(result);
	}

}
