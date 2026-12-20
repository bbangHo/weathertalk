package kr.weathertalk.neighborhood.internal.dataset;

import java.io.BufferedReader;
import java.io.IOException;
import java.io.Reader;
import java.io.UncheckedIOException;
import java.time.Clock;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.regex.Pattern;

import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

import kr.weathertalk.neighborhood.ForecastGrid;

/**
 * 동네 기준 데이터 적재기 (02 §3.2, BR-NBR-03, ADR 0016). 버전 단위로 통째 적재한다.
 * <p>
 * 입력: 행정동 CSV(UTF-8, 머리글 필수) — 기상청 「격자_위경도」 변환본 형식
 * {@code code,sido_name,sigungu_name,eupmyeondong_name,grid_nx,grid_ny,longitude,latitude[,location_updated]}.
 * 대표 좌표·예보 격자는 파일 값을 그대로 쓴다. 격자를 비우면 대표 좌표로 계산하고, 파일 격자가 계산식 결과와 다르면
 * 비교 보고서에 경고로만 남긴다(파일 값 우선). 경계는 받지 않는다(동네 판정은 앱이 대표점 최근접으로 한다).
 * <p>
 * 규칙: 코드 중복·대표 좌표가 없는 행이 있으면 아무것도 바꾸지 않고 실패한다.
 * 이번 버전에 없는 기존 동네는 폐지(RETIRED)로 바꾼다(삭제하지 않음 — 과거 기록이 동네 ID를 참조).
 * 동네 ID = 행정동 코드라 같은 코드는 언제나 한 행이다(유일 제약, legacy 04-#26). 같은 입력을 다시 적재해도 결과가 같다(멱등, legacy 04-#25).
 * 동시에 두 적재가 돌지 않도록 트랜잭션 잠금을 건다.
 */
@Component
public class NeighborhoodDatasetLoader {

	private static final Pattern CODE = Pattern.compile("[0-9]{2,10}");

	private record CodeRow(String code, String sido, String sigungu, String eupmyeondong, ForecastGrid grid,
			Double latitude, Double longitude) {
	}

	private final NeighborhoodDatasetRepository dataset;
	private final Clock clock;

	NeighborhoodDatasetLoader(NeighborhoodDatasetRepository dataset, Clock clock) {
		this.dataset = dataset;
		this.clock = clock;
	}

	@Transactional
	public DatasetLoadReport load(String version, Reader codesCsv) {
		if (version == null || version.isBlank() || version.length() > 40) {
			throw new IllegalArgumentException("데이터 버전은 1~40자여야 합니다.");
		}
		Map<String, CodeRow> rows = parseCsv(codesCsv);
		for (CodeRow row : rows.values()) {
			if (row.latitude() == null) {
				throw new IllegalArgumentException("대표 좌표가 없는 동네입니다: " + row.code());
			}
		}

		dataset.lock();
		Map<String, NeighborhoodDatasetRepository.Stored> existing = dataset.findAll();

		List<String> added = new ArrayList<>();
		List<String> changed = new ArrayList<>();
		List<String> gridWarnings = new ArrayList<>();
		List<NeighborhoodDatasetRepository.Row> upserts = new ArrayList<>(rows.size());
		for (CodeRow row : rows.values()) {
			double lat = row.latitude();
			double lon = row.longitude();
			ForecastGrid computed = ForecastGridConverter.toGrid(lat, lon);
			ForecastGrid grid = row.grid() != null ? row.grid() : computed;
			if (!grid.equals(computed)) {
				gridWarnings.add(row.code() + " 파일(" + grid.nx() + "," + grid.ny() + ") 계산(" + computed.nx() + ","
						+ computed.ny() + ")");
			}
			NeighborhoodDatasetRepository.Row next = new NeighborhoodDatasetRepository.Row(row.code(), row.sido(),
					row.sigungu(), row.eupmyeondong(), lat, lon, grid);
			NeighborhoodDatasetRepository.Stored before = existing.get(row.code());
			if (before == null) {
				added.add(row.code());
			}
			else if (!unchanged(before, next)) {
				changed.add(row.code());
			}
			upserts.add(next);
		}

		dataset.startVersion(version, clock.instant());
		dataset.upsertValid(upserts, version);
		List<String> retired = dataset.retireAllExcept(rows.keySet(), version);
		dataset.updateCounts(version, rows.size(), added.size(), changed.size(), retired.size());
		return new DatasetLoadReport(version, rows.size(), List.copyOf(added), List.copyOf(changed),
				retired.stream().sorted().toList(), List.copyOf(gridWarnings));
	}

	private static boolean unchanged(NeighborhoodDatasetRepository.Stored before, NeighborhoodDatasetRepository.Row row) {
		return before.valid() && before.sido().equals(row.sido()) && before.sigungu().equals(row.sigungu())
				&& before.eupmyeondong().equals(row.eupmyeondong()) && before.latitude() == row.latitude()
				&& before.longitude() == row.longitude() && before.grid().equals(row.grid());
	}

	private static Map<String, CodeRow> parseCsv(Reader reader) {
		Map<String, CodeRow> rows = new LinkedHashMap<>();
		try (BufferedReader in = new BufferedReader(reader)) {
			String header = in.readLine();
			if (header == null) {
				throw new IllegalArgumentException("CSV가 비어 있습니다.");
			}
			List<String> columns = split(header.replace("﻿", ""));
			Map<String, Integer> index = new HashMap<>();
			for (int i = 0; i < columns.size(); i++) {
				index.put(columns.get(i), i);
			}
			for (String required : List.of("code", "sido_name", "sigungu_name", "eupmyeondong_name")) {
				if (!index.containsKey(required)) {
					throw new IllegalArgumentException("CSV 머리글에 " + required + " 열이 없습니다.");
				}
			}
			String line;
			int lineNo = 1;
			while ((line = in.readLine()) != null) {
				lineNo++;
				if (line.isBlank()) {
					continue;
				}
				List<String> cells = split(line);
				String code = cell(cells, index.get("code"));
				if (!CODE.matcher(code).matches()) {
					throw new IllegalArgumentException("CSV " + lineNo + "행: 행정동 코드 형식이 틀립니다.");
				}
				String nx = cell(cells, index.get("grid_nx"));
				String ny = cell(cells, index.get("grid_ny"));
				ForecastGrid grid = nx.isEmpty() || ny.isEmpty() ? null
						: new ForecastGrid(Integer.parseInt(nx), Integer.parseInt(ny));
				String lat = cell(cells, index.get("latitude"));
				String lon = cell(cells, index.get("longitude"));
				Double latitude = null;
				Double longitude = null;
				if (!lat.isEmpty() && !lon.isEmpty()) {
					latitude = Double.parseDouble(lat);
					longitude = Double.parseDouble(lon);
					if (latitude < -90 || latitude > 90 || longitude < -180 || longitude > 180) {
						throw new IllegalArgumentException("CSV " + lineNo + "행: 대표 좌표가 범위를 벗어났습니다.");
					}
				}
				CodeRow row = new CodeRow(code, required(cells, index.get("sido_name"), lineNo),
						required(cells, index.get("sigungu_name"), lineNo),
						required(cells, index.get("eupmyeondong_name"), lineNo), grid, latitude, longitude);
				if (rows.putIfAbsent(code, row) != null) {
					throw new IllegalArgumentException("CSV에 행정동 코드가 중복됩니다: " + code);
				}
			}
		}
		catch (IOException e) {
			throw new UncheckedIOException(e);
		}
		if (rows.isEmpty()) {
			throw new IllegalArgumentException("CSV에 동네가 없습니다.");
		}
		return rows;
	}

	private static List<String> split(String line) {
		List<String> cells = new ArrayList<>();
		for (String cell : line.split(",", -1)) {
			String trimmed = cell.strip();
			if (trimmed.length() >= 2 && trimmed.startsWith("\"") && trimmed.endsWith("\"")) {
				trimmed = trimmed.substring(1, trimmed.length() - 1).strip();
			}
			cells.add(trimmed);
		}
		return cells;
	}

	private static String cell(List<String> cells, Integer index) {
		return index == null || index >= cells.size() ? "" : cells.get(index);
	}

	private static String required(List<String> cells, Integer index, int lineNo) {
		String value = cell(cells, index);
		if (value.isEmpty() || value.length() > 40) {
			throw new IllegalArgumentException("CSV " + lineNo + "행: 이름이 비었거나 40자를 넘습니다.");
		}
		return value;
	}

}
