package kr.weathertalk.feeling;

import static kr.weathertalk.neighborhood.NeighborhoodTestData.N1;
import static kr.weathertalk.weather.WeatherStubs.kst;
import static org.assertj.core.api.Assertions.assertThat;

import java.time.Duration;
import java.time.Instant;
import java.util.UUID;

import org.junit.jupiter.api.Test;

import kr.weathertalk.IntegrationTest;
import kr.weathertalk.member.TemperatureSensitivity;
import kr.weathertalk.shared.Ids.MemberId;
import kr.weathertalk.shared.Ids.NeighborhoodId;

/**
 * 개인 체감 조정 (FR-FEL-12). 기준표: 23.5℃ → 보통 5, 추위를 많이 탐 4. 0℃ → 보통 1(매우 추움).
 */
@IntegrationTest
class PersonalFeelingOffsetTests extends FeelingTestBase {

	static final Instant NOW = kst("2026-10-13T09:15");

	private int count;

	private void records(UUID member, TemperatureSensitivity sensitivity, int level, double temperature, int n,
			FeelingRecordSource source) {
		for (int i = 0; i < n; i++) {
			insertRecord(N1, sensitivity, NOW.minus(Duration.ofHours(++count)), level, null, null, source, member,
					temperature);
		}
	}

	private int offset(UUID member, TemperatureSensitivity current) {
		return feelingApi.findPersonalOffset(new MemberId(member), current);
	}

	/** 기록 5건 미만은 0, 평균 −1단계면 −1. 평균이 2단계 넘게 벌어져도 ±1을 넘지 않는다. */
	@Test
	void offsetNeedsMinRecordsAndIsCappedAtOneStep() {
		clock.set(NOW);
		UUID member = UUID.randomUUID();
		records(member, TemperatureSensitivity.NORMAL, 4, 23.5, 4, FeelingRecordSource.DIRECT);
		assertThat(offset(member, TemperatureSensitivity.NORMAL)).isZero();

		records(member, TemperatureSensitivity.NORMAL, 4, 23.5, 1, FeelingRecordSource.DIRECT);
		assertThat(offset(member, TemperatureSensitivity.NORMAL)).isEqualTo(-1);

		UUID hot = UUID.randomUUID();
		records(hot, TemperatureSensitivity.NORMAL, 7, 23.5, 5, FeelingRecordSource.DIRECT);
		assertThat(offset(hot, TemperatureSensitivity.NORMAL)).isEqualTo(1);
	}

	/**
	 * 되먹임: 피드백은 '보여준 태그 ±1'로 저장된다. 조정된 값(5 − 1 = 4)에 "맞아요"를 반복해도 −1이 유지되고,
	 * "더 추워요"(3)를 반복해도 −1을 넘지 않는다. "더 더워요"(5)를 반복하면 조정이 풀린다.
	 */
	@Test
	void feedbackOnAdjustedValueKeepsOffsetStable() {
		clock.set(NOW);
		UUID member = UUID.randomUUID();
		records(member, TemperatureSensitivity.NORMAL, 4, 23.5, 5, FeelingRecordSource.DIRECT);
		assertThat(offset(member, TemperatureSensitivity.NORMAL)).isEqualTo(-1);

		records(member, TemperatureSensitivity.NORMAL, 4, 23.5, 30, FeelingRecordSource.FEEDBACK);
		assertThat(offset(member, TemperatureSensitivity.NORMAL)).isEqualTo(-1);

		records(member, TemperatureSensitivity.NORMAL, 3, 23.5, 30, FeelingRecordSource.FEEDBACK);
		assertThat(offset(member, TemperatureSensitivity.NORMAL)).isEqualTo(-1);

		UUID changing = UUID.randomUUID();
		records(changing, TemperatureSensitivity.NORMAL, 4, 23.5, 5, FeelingRecordSource.DIRECT);
		records(changing, TemperatureSensitivity.NORMAL, 5, 23.5, 30, FeelingRecordSource.FEEDBACK);
		assertThat(offset(changing, TemperatureSensitivity.NORMAL)).isZero();
	}

	/** 민감도를 바꾸면 옛 기록도 새 그룹의 예상으로 다시 잰다: 보통(5)보다 춥던 4단계 기록은 추위를 많이 탐(4) 기준으로는 차이 0. */
	@Test
	void offsetUsesCurrentGroupAfterSensitivityChange() {
		clock.set(NOW);
		UUID member = UUID.randomUUID();
		records(member, TemperatureSensitivity.NORMAL, 4, 23.5, 5, FeelingRecordSource.DIRECT);
		assertThat(offset(member, TemperatureSensitivity.NORMAL)).isEqualTo(-1);
		assertThat(offset(member, TemperatureSensitivity.COLD_SENSITIVE)).isZero();
	}

	/**
	 * 양 끝: 예상이 1단계(매우 추움)면 더 춥게 기록할 수 없어 차이가 0으로 잡히고, 조정된 값도 1단계를 넘지 않는다.
	 * 한겨울에는 "춥게 느끼는 편" 조정이 기록에도 화면에도 나타나지 않는다.
	 */
	@Test
	void extremeLevelsCannotShiftFurther() {
		clock.set(NOW);
		UUID member = UUID.randomUUID();
		records(member, TemperatureSensitivity.NORMAL, 1, 0.0, 5, FeelingRecordSource.DIRECT);
		assertThat(offset(member, TemperatureSensitivity.NORMAL)).isZero();

		assertThat(feeling(TemperatureTag.VERY_COLD, DerivationSource.REFERENCE_TABLE).personalized(-1).temperatureTag())
			.isEqualTo(TemperatureTag.VERY_COLD);
		assertThat(feeling(TemperatureTag.VERY_HOT, DerivationSource.FEELING_MAPPING).personalized(1).temperatureTag())
			.isEqualTo(TemperatureTag.VERY_HOT);
		assertThat(feeling(TemperatureTag.HOT, DerivationSource.FEELING_MAPPING).personalized(-1).temperatureTag())
			.isEqualTo(TemperatureTag.SLIGHTLY_HOT);
	}

	/** 동네 체감 값은 옮기지 않는다(경향이 기준표 대비라 이웃과 기준표의 차이를 두 번 반영하지 않게). */
	@Test
	void neighborhoodFeelingIsNotShifted() {
		assertThat(feeling(TemperatureTag.SLIGHTLY_COLD, DerivationSource.NEIGHBORHOOD_FEELING).personalized(-1)
			.temperatureTag()).isEqualTo(TemperatureTag.SLIGHTLY_COLD);
	}

	private static SensitivityFeeling feeling(TemperatureTag tag, DerivationSource source) {
		return new SensitivityFeeling(new NeighborhoodId(N1.value()), TemperatureSensitivity.NORMAL, NOW,
				SensitivityFeeling.TimeKind.CURRENT, tag, null, null, source, null, null, null, tag, NOW);
	}

}
