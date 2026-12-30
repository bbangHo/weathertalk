package kr.weathertalk.feeling;

import java.time.Instant;

import kr.weathertalk.member.TemperatureSensitivity;
import kr.weathertalk.shared.Ids.NeighborhoodId;

/**
 * 민감도별 체감 (FR-FEL-04, BR-FEL-13). 체감온도 수치와는 별개다.
 *
 * @param basisTime 기준 시각(정시)
 * @param humidityTag 산출 단계가 제공할 때만(동네 체감·체감 매핑)
 * @param windTag 산출 단계가 제공할 때만
 * @param sampleCount 근거 표본 수(동네 체감·체감 매핑일 때)
 * @param mappingVersion 체감 매핑일 때만
 * @param mappingLayer 체감 매핑일 때만: 값을 얻은 셀 층(세부/계절 없음/축약)
 * @param weatherBasedTemperatureTag 고정 기준표만으로 계산한 기상값 기준 온도 태그. 기온을 얻지 못하면 null
 * @param derivedAt 산출 시각. 체감 피드백 때 앱이 그대로 돌려보낸다(feeling.feedback.max-shown-age)
 */
public record SensitivityFeeling(NeighborhoodId neighborhoodId, TemperatureSensitivity temperatureSensitivity,
		Instant basisTime, TimeKind timeKind, TemperatureTag temperatureTag, HumidityTag humidityTag, WindTag windTag,
		DerivationSource source, Integer sampleCount, Integer mappingVersion, MappingLayer mappingLayer,
		TemperatureTag weatherBasedTemperatureTag, Instant derivedAt) {

	/**
	 * 개인 체감 조정(FR-FEL-12)을 적용한 사본: 온도 태그만 offset 단계 옮기고 양 끝(1, 7)을 넘지 않는다.
	 * 동네 체감 값은 그대로 둔다. 경향은 매핑·기준표 대비라, 동네 값에 또 옮기면 이웃과 기준표의 차이까지 두 번 반영된다.
	 */
	public SensitivityFeeling personalized(int offset) {
		return offset == 0 || source == DerivationSource.NEIGHBORHOOD_FEELING ? this
				: new SensitivityFeeling(neighborhoodId, temperatureSensitivity, basisTime, timeKind,
						temperatureTag.shift(offset), humidityTag, windTag, source, sampleCount, mappingVersion,
						mappingLayer, weatherBasedTemperatureTag, derivedAt);
	}

	/** 기준 시각이 현재 정시와 같으면 현재, 이후면 미래, 이전이면 과거 (FR-FEL-04 규칙 1). */
	public enum TimeKind {

		CURRENT, FUTURE, PAST

	}

}
