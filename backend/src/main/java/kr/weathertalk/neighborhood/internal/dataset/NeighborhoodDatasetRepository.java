package kr.weathertalk.neighborhood.internal.dataset;

import java.sql.Timestamp;
import java.time.Instant;
import java.util.Collection;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

import kr.weathertalk.neighborhood.ForecastGrid;
import kr.weathertalk.shared.lock.TransactionLockStore;

/** 동네 기준 데이터 적재 저장(nbr_dataset_version, nbr_neighborhood). */
@Repository
class NeighborhoodDatasetRepository {

	record Stored(String sido, String sigungu, String eupmyeondong, double latitude, double longitude, ForecastGrid grid,
			boolean valid) {
	}

	record Row(String code, String sido, String sigungu, String eupmyeondong, double latitude, double longitude,
			ForecastGrid grid) {
	}

	private final JdbcClient jdbc;
	private final NamedParameterJdbcTemplate batch;
	private final TransactionLockStore locks;

	NeighborhoodDatasetRepository(JdbcClient jdbc, NamedParameterJdbcTemplate batch, TransactionLockStore locks) {
		this.jdbc = jdbc;
		this.batch = batch;
		this.locks = locks;
	}

	/** 동시에 두 적재가 돌지 않게 트랜잭션 끝까지 잠근다. */
	void lock() {
		locks.lock("nbr.dataset-load");
	}

	boolean isLoaded(String version) {
		return jdbc.sql("SELECT count(*) FROM nbr_dataset_version WHERE version = :v")
			.param("v", version)
			.query(Integer.class)
			.single() > 0;
	}

	Map<String, Stored> findAll() {
		Map<String, Stored> result = new HashMap<>();
		jdbc.sql("SELECT code, sido_name, sigungu_name, eupmyeondong_name, representative_lat, representative_lon, "
				+ "grid_nx, grid_ny, status FROM nbr_neighborhood")
			.query(rs -> {
				result.put(rs.getString("code"),
						new Stored(rs.getString("sido_name"), rs.getString("sigungu_name"),
								rs.getString("eupmyeondong_name"), rs.getDouble("representative_lat"),
								rs.getDouble("representative_lon"),
								new ForecastGrid(rs.getInt("grid_nx"), rs.getInt("grid_ny")),
								"VALID".equals(rs.getString("status"))));
			});
		return result;
	}

	/** 버전 행을 만든다(이미 있으면 적재 시각만 바꾼다). 집계는 {@link #updateCounts}로 채운다. */
	void startVersion(String version, Instant loadedAt) {
		jdbc.sql("INSERT INTO nbr_dataset_version (version, loaded_at, total_count, added_count, changed_count, retired_count) "
				+ "VALUES (:v, :at, 0, 0, 0, 0) AS new ON DUPLICATE KEY UPDATE loaded_at = new.loaded_at")
			.param("v", version)
			.param("at", Timestamp.from(loadedAt))
			.update();
	}

	/** 동네를 넣거나 덮어쓰고 유효로 되돌린다. */
	void upsertValid(List<Row> rows, String version) {
		batch.batchUpdate("""
				INSERT INTO nbr_neighborhood (code, sido_name, sigungu_name, eupmyeondong_name, representative_lat,
				    representative_lon, grid_nx, grid_ny, status, dataset_version)
				VALUES (:code, :sido, :sigungu, :emd, :lat, :lon, :nx, :ny, 'VALID', :v) AS new
				ON DUPLICATE KEY UPDATE sido_name = new.sido_name, sigungu_name = new.sigungu_name,
				    eupmyeondong_name = new.eupmyeondong_name, representative_lat = new.representative_lat,
				    representative_lon = new.representative_lon, grid_nx = new.grid_nx, grid_ny = new.grid_ny,
				    status = 'VALID', dataset_version = new.dataset_version
				""", rows.stream()
			.map(row -> new MapSqlParameterSource().addValue("code", row.code())
				.addValue("sido", row.sido())
				.addValue("sigungu", row.sigungu())
				.addValue("emd", row.eupmyeondong())
				.addValue("lat", row.latitude())
				.addValue("lon", row.longitude())
				.addValue("nx", row.grid().nx())
				.addValue("ny", row.grid().ny())
				.addValue("v", version))
			.toArray(MapSqlParameterSource[]::new));
	}

	/** keep에 없는 유효 동네를 폐지로 바꾸고 그 코드를 돌려준다. 잠금({@link #lock}) 안에서 부른다. */
	List<String> retireAllExcept(Collection<String> keep, String version) {
		List<String> retired = jdbc
			.sql("SELECT code FROM nbr_neighborhood WHERE status = 'VALID' AND code NOT IN (:codes) ORDER BY code")
			.param("codes", keep)
			.query(String.class)
			.list();
		if (!retired.isEmpty()) {
			jdbc.sql("UPDATE nbr_neighborhood SET status = 'RETIRED', dataset_version = :v WHERE code IN (:codes)")
				.param("v", version)
				.param("codes", retired)
				.update();
		}
		return retired;
	}

	void updateCounts(String version, int total, int added, int changed, int retired) {
		jdbc.sql("UPDATE nbr_dataset_version SET total_count = :t, added_count = :a, changed_count = :c, retired_count = :r "
				+ "WHERE version = :v")
			.param("t", total)
			.param("a", added)
			.param("c", changed)
			.param("r", retired)
			.param("v", version)
			.update();
	}

}
