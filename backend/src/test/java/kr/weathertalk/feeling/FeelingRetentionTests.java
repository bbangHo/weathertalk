package kr.weathertalk.feeling;

import static kr.weathertalk.neighborhood.NeighborhoodTestData.N2;
import static kr.weathertalk.weather.WeatherStubs.kst;
import static org.assertj.core.api.Assertions.assertThat;

import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.UUID;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.test.context.TestPropertySource;

import kr.weathertalk.IntegrationTest;
import kr.weathertalk.feeling.internal.FeelingMappingRecalculation;
import kr.weathertalk.member.TemperatureSensitivity;
import kr.weathertalk.shared.jdbc.UuidBytes;

@IntegrationTest
@TestPropertySource(properties = "privacy.retention.enabled=true")
class FeelingRetentionTests extends FeelingTestBase {

	@Autowired
	FeelingMappingRecalculation recalculation;

	@Test
	void preservesQualifiedGroupEstimateAfterUnlinkedRecordsExpire() {
		Instant now = kst("2026-10-13T09:15");
		Instant recordedAt = now.minus(Duration.ofDays(1));
		clock.set(now);
		jdbc.sql("TRUNCATE feeling_group_baseline").update();
		for (int i = 0; i < 28; i++) {
			insertSample(UUID.randomUUID(), recordedAt, 4);
		}
		UUID repeatedMember = UUID.randomUUID();
		for (int i = 0; i < 40; i++) {
			insertSample(repeatedMember, recordedAt.minusSeconds(i), 7);
		}
		recalculation.recalculate();
		assertThat(groupEstimate()).isEmpty();

		insertSample(UUID.randomUUID(), recordedAt.plusSeconds(1), 7);
		recalculation.recalculate();
		assertThat(groupEstimate()).containsExactly(4);

		jdbc.sql("UPDATE feeling_record SET member_id = NULL").update();
		UUID activeRecord = insertSample(UUID.randomUUID(), recordedAt, 5);
		clock.set(now.plus(Duration.ofDays(365)));
		var result = recalculation.recalculate();
		assertThat(groupEstimate()).containsExactly(4);
		assertThat(jdbc.sql("SELECT id FROM feeling_record").query((rs, n) -> UuidBytes.read(rs, 1)).list()).containsExactly(activeRecord);
		assertThat(jdbc.sql("SELECT temperature_level FROM feeling_mapping_cell WHERE version = :version AND layer = 'COARSE'")
			.param("version", result.version()).query(Integer.class).single()).isEqualTo(4);
	}

	private UUID insertSample(UUID member, Instant recordedAt, int level) {
		return insertRecord(N2, TemperatureSensitivity.NORMAL, recordedAt, level, null, null,
				FeelingRecordSource.DIRECT, member, 10.0);
	}

	private List<Integer> groupEstimate() {
		return jdbc.sql("SELECT temperature_level FROM feeling_group_baseline").query(Integer.class).list();
	}
}
