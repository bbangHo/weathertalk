package kr.weathertalk.feeling.internal;

import java.sql.Timestamp;
import java.time.Duration;
import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;

import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

import kr.weathertalk.feeling.HumidityTag;
import kr.weathertalk.feeling.MappingLayer;
import kr.weathertalk.feeling.TemperatureTag;
import kr.weathertalk.feeling.WindTag;
import kr.weathertalk.member.TemperatureSensitivity;
import tools.jackson.databind.json.JsonMapper;

import kr.weathertalk.shared.lock.TransactionLockStore;

/**
 * 체감 매핑 버전·셀 저장소 (feeling_mapping_version, feeling_mapping_cell). 설정값·검증 결과·적중률은 JSON 열로 버전에 함께 둔다.
 */
@Repository
class FeelingMappingRepository {

	private static final int MIN_BASELINE_CONTRIBUTORS = 30;

	/** 매핑 버전 상태 (04 §3.5). */
	enum Status {

		CREATED, APPLIED, ARCHIVED, DISCARDED, REJECTED

	}

	/** 매핑 버전 요약(셀 제외). */
	record VersionRow(int version, Status status, Instant createdAt, Instant inputFrom, Instant inputTo,
			String validation, String hitRate, Instant appliedAt, Instant archivedAt) {
	}

	private final JdbcClient jdbc;
	private final JsonMapper json;
	private final TransactionLockStore locks;

	FeelingMappingRepository(JdbcClient jdbc, JsonMapper json, TransactionLockStore locks) {
		this.jdbc = jdbc;
		this.json = json;
		this.locks = locks;
	}

	/** 재계산을 트랜잭션 끝까지 한 줄로 세운다(정기 작업 잠금과 별개로, 운영 재실행이 겹쳐도 버전 번호가 엉키지 않게). */
	void lock() {
		locks.lock("feeling_mapping_version");
	}

	int nextVersion() {
		// 한 줄짜리 번호 표(V1__baseline.sql). LAST_INSERT_ID(값)은 이 커넥션에만 값을 남기므로 다른 요청과 섞이지 않는다
		jdbc.sql("UPDATE feeling_mapping_version_seq SET next_val = LAST_INSERT_ID(next_val + 1)").update();
		return jdbc.sql("SELECT LAST_INSERT_ID()").query(Integer.class).single();
	}

	/**
	 * 각 그룹·기온 구간에 회원당 중앙값 한 표만 반영한다. 보존 표에는 개인 값과 표본 수를 저장하지 않는다.
	 * 중앙값은 정렬한 n개 중 ceil(n/2)번째 값이다(PostgreSQL percentile_disc(0.5)와 같은 값). 이미 있는 구간은 그대로 둔다.
	 */
	void captureGroupBaseline(Instant from, Instant to, MappingSettings settings) {
		jdbc.sql("""
				INSERT INTO feeling_group_baseline
				    (temperature_sensitivity, temp_min, temp_max, bin_width, temperature_bin, temperature_level)
				WITH binned AS (
				    SELECT member_id, temperature_sensitivity, temperature_level,
				           CASE WHEN snapshot_temperature < :min THEN 0
				                WHEN snapshot_temperature >= :max THEN :last
				                ELSE 1 + FLOOR((snapshot_temperature - :min) / :width) END AS bin
				    FROM feeling_record
				    WHERE member_id IS NOT NULL AND source = 'DIRECT' AND snapshot_status = 'SECURED'
				      AND snapshot_temperature IS NOT NULL
				      AND recorded_at > :from AND recorded_at <= :to
				), member_ranked AS (
				    SELECT temperature_sensitivity, bin, temperature_level,
				           ROW_NUMBER() OVER (PARTITION BY member_id, temperature_sensitivity, bin ORDER BY temperature_level) AS rn,
				           COUNT(*) OVER (PARTITION BY member_id, temperature_sensitivity, bin) AS n
				    FROM binned
				), group_ranked AS (
				    SELECT temperature_sensitivity, bin, temperature_level,
				           ROW_NUMBER() OVER (PARTITION BY temperature_sensitivity, bin ORDER BY temperature_level) AS rn,
				           COUNT(*) OVER (PARTITION BY temperature_sensitivity, bin) AS n
				    FROM member_ranked
				    WHERE rn = CEIL(n / 2)
				)
				SELECT temperature_sensitivity, :min, :max, :width, bin, temperature_level
				FROM group_ranked
				WHERE rn = CEIL(n / 2) AND n >= :contributors
				ON DUPLICATE KEY UPDATE temperature_level = feeling_group_baseline.temperature_level
				""")
			.param("min", settings.tempMin())
			.param("max", settings.tempMax())
			.param("width", settings.tempBinWidth())
			.param("last", settings.temperatureBinCount() - 1)
			.param("from", Timestamp.from(from))
			.param("to", Timestamp.from(to))
			.param("contributors", MIN_BASELINE_CONTRIBUTORS)
			.update();
	}

	List<MappingCell> groupBaseline(MappingSettings settings) {
		return jdbc.sql("""
				SELECT temperature_sensitivity, temperature_bin, temperature_level FROM feeling_group_baseline
				WHERE temp_min = :min AND temp_max = :max AND bin_width = :width
				""")
			.param("min", settings.tempMin())
			.param("max", settings.tempMax())
			.param("width", settings.tempBinWidth())
			.query((rs, n) -> new MappingCell(
					MappingCell.Key.coarse(TemperatureSensitivity.valueOf(rs.getString(1)), rs.getInt(2)),
					TemperatureTag.of(rs.getInt(3)), null, null, MIN_BASELINE_CONTRIBUTORS, MIN_BASELINE_CONTRIBUTORS))
			.list();
	}

	void purgeExpiredUnlinkedRecords(Instant now) {
		jdbc.sql("DELETE FROM feeling_record WHERE member_id IS NULL AND recorded_at <= :cutoff")
			.param("cutoff", Timestamp.from(now.minus(Duration.ofDays(365))))
			.update();
	}

	Optional<Instant> lastCreatedAt() {
		return jdbc.sql("SELECT max(created_at) FROM feeling_mapping_version")
			.query((rs, n) -> rs.getTimestamp(1))
			.optional()
			.map(Timestamp::toInstant);
	}

	void insertVersion(int version, Instant createdAt, Instant inputFrom, Instant inputTo, MappingSettings settings,
			Object validation, Object hitRate) {
		jdbc.sql("INSERT INTO feeling_mapping_version (version, status, created_at, input_from, input_to, settings, "
				+ "validation, hit_rate) VALUES (:v, 'CREATED', :created, :from, :to, CAST(:settings AS JSON), "
				+ "CAST(:validation AS JSON), CAST(:hitRate AS JSON))")
			.param("v", version)
			.param("created", Timestamp.from(createdAt))
			.param("from", Timestamp.from(inputFrom))
			.param("to", Timestamp.from(inputTo))
			.param("settings", json.writeValueAsString(settings))
			.param("validation", json.writeValueAsString(validation))
			.param("hitRate", json.writeValueAsString(hitRate))
			.update();
	}

	void insertCells(int version, List<MappingCell> cells) {
		for (MappingCell c : cells) {
			MappingCell.Key k = c.key();
			jdbc.sql("INSERT INTO feeling_mapping_cell (version, layer, temperature_sensitivity, season, temperature_bin, "
					+ "humidity_bin, wind_bin, temperature_level, humidity_level, wind_level, sample_count, weighted_count) "
					+ "VALUES (:v, :layer, :sens, :season, :t, :h, :w, :tl, :hl, :wl, :count, :weighted)")
				.param("v", version)
				.param("layer", k.layer().name())
				.param("sens", k.sensitivity().name())
				.param("season", k.season() == null ? null : k.season().name(), java.sql.Types.VARCHAR)
				.param("t", k.temperatureBin())
				.param("h", k.humidityBin(), java.sql.Types.SMALLINT)
				.param("w", k.windBin(), java.sql.Types.SMALLINT)
				.param("tl", c.temperature().level())
				.param("hl", c.humidity() == null ? null : c.humidity().level(), java.sql.Types.SMALLINT)
				.param("wl", c.wind() == null ? null : c.wind().level(), java.sql.Types.SMALLINT)
				.param("count", c.sampleCount())
				.param("weighted", c.weightedCount())
				.update();
		}
	}

	void updateStatus(int version, Status status, Instant at) {
		String column = switch (status) {
			case APPLIED -> ", applied_at = :at";
			case ARCHIVED -> ", archived_at = :at";
			default -> "";
		};
		jdbc.sql("UPDATE feeling_mapping_version SET status = :status" + column + " WHERE version = :v")
			.param("status", status.name())
			.param("at", Timestamp.from(at))
			.param("v", version)
			.update();
	}

	Optional<Integer> appliedVersion() {
		return jdbc.sql("SELECT version FROM feeling_mapping_version WHERE status = 'APPLIED'")
			.query(Integer.class)
			.optional();
	}

	/** 보관 버전 중 최근 retained개를 넘는 것(오래된 것). */
	List<Integer> archivedBeyond(int retained) {
		return jdbc.sql("SELECT version FROM feeling_mapping_version WHERE status = 'ARCHIVED' ORDER BY version DESC")
			.query(Integer.class)
			.list()
			.stream()
			.skip(retained)
			.toList();
	}

	/** 폐기: 셀을 지우고 버전 요약(설정·검증·적중률)은 남긴다. */
	void discard(int version) {
		jdbc.sql("DELETE FROM feeling_mapping_cell WHERE version = :v").param("v", version).update();
		jdbc.sql("UPDATE feeling_mapping_version SET status = 'DISCARDED' WHERE version = :v")
			.param("v", version)
			.update();
	}

	Optional<VersionRow> findVersion(int version) {
		return jdbc.sql("SELECT version, status, created_at, input_from, input_to, validation, hit_rate, applied_at, archived_at FROM feeling_mapping_version WHERE version = :v")
			.param("v", version)
			.query((rs, n) -> new VersionRow(rs.getInt("version"), Status.valueOf(rs.getString("status")),
					rs.getTimestamp("created_at").toInstant(), rs.getTimestamp("input_from").toInstant(),
					rs.getTimestamp("input_to").toInstant(), rs.getString("validation"), rs.getString("hit_rate"),
					instant(rs.getTimestamp("applied_at")), instant(rs.getTimestamp("archived_at"))))
			.optional();
	}

	int cellCount(int version) {
		return jdbc.sql("SELECT count(*) FROM feeling_mapping_cell WHERE version = :v")
			.param("v", version)
			.query(Integer.class)
			.single();
	}

	/** 버전 하나를 셀과 함께 메모리로 올린다. 그 버전을 만들 때의 설정값(구간 정의)도 함께. */
	Optional<LoadedMapping> load(int version) {
		Optional<String> settingsJson = jdbc.sql("SELECT settings FROM feeling_mapping_version WHERE version = :v")
			.param("v", version)
			.query(String.class)
			.optional();
		if (settingsJson.isEmpty()) {
			return Optional.empty();
		}
		MappingSettings settings = json.readValue(settingsJson.get(), MappingSettings.class);
		Map<MappingCell.Key, MappingCell> cells = new LinkedHashMap<>();
		jdbc.sql("SELECT layer, temperature_sensitivity, season, temperature_bin, humidity_bin, wind_bin, "
				+ "temperature_level, humidity_level, wind_level, sample_count, weighted_count FROM feeling_mapping_cell "
				+ "WHERE version = :v")
			.param("v", version)
			.query((rs, n) -> {
				String season = rs.getString("season");
				Integer h = (Integer) rs.getObject("humidity_bin", Integer.class);
				Integer w = (Integer) rs.getObject("wind_bin", Integer.class);
				Integer hl = (Integer) rs.getObject("humidity_level", Integer.class);
				Integer wl = (Integer) rs.getObject("wind_level", Integer.class);
				MappingCell.Key key = new MappingCell.Key(MappingLayer.valueOf(rs.getString("layer")),
						TemperatureSensitivity.valueOf(rs.getString("temperature_sensitivity")),
						season == null ? null : Season.valueOf(season), rs.getInt("temperature_bin"), h, w);
				return new MappingCell(key, TemperatureTag.of(rs.getInt("temperature_level")),
						hl == null ? null : HumidityTag.of(hl), wl == null ? null : WindTag.of(wl),
						rs.getInt("sample_count"), rs.getDouble("weighted_count"));
			})
			.list()
			.forEach(cell -> cells.put(cell.key(), cell));
		return Optional.of(new LoadedMapping(version, settings, Map.copyOf(cells)));
	}

	private static Instant instant(Timestamp timestamp) {
		return timestamp == null ? null : timestamp.toInstant();
	}

}
