package kr.weathertalk.home;

import static kr.weathertalk.neighborhood.NeighborhoodTestData.N1;
import static kr.weathertalk.neighborhood.NeighborhoodTestData.N7;
import static kr.weathertalk.weather.WeatherStubs.kst;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.lang.reflect.InvocationHandler;
import java.lang.reflect.InvocationTargetException;
import java.lang.reflect.Method;
import java.lang.reflect.Proxy;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.Connection;
import java.sql.SQLException;
import java.sql.Statement;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Queue;
import java.util.TreeMap;
import java.util.UUID;
import java.util.concurrent.ConcurrentLinkedQueue;
import java.util.function.Function;
import java.util.stream.Collectors;

import javax.sql.DataSource;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.config.BeanPostProcessor;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.http.HttpHeaders;
import org.springframework.jdbc.datasource.DelegatingDataSource;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

import com.jayway.jsonpath.JsonPath;

import kr.weathertalk.AuthTestClient;
import kr.weathertalk.IntegrationTest;
import kr.weathertalk.feeling.FeelingTestBase;
import kr.weathertalk.member.TemperatureSensitivity;
import kr.weathertalk.neighborhood.ForecastGrid;
import kr.weathertalk.weather.WeatherStubs;

/**
 * 조사용 측정(운영 코드 변경 없음): 홈 1건이 DB를 몇 번 치는지 JDBC 단에서 센다.
 * DataSource를 감싸 연결 대여·SQL 실행·커밋/롤백·자동 커밋 문장을 기록하고, 호출 스택의 HomeComposer 바로 아래 모듈 API 메서드로 섹션을 가린다.
 * Postgres가 세는 트랜잭션 수(pg_stat_database xact_commit+xact_rollback 증가분)도 함께 재서 JDBC 집계와 맞는지 본다.
 * 결과는 build/home-db-calls.md에 쓴다.
 */
@IntegrationTest
class HomeDbCallMeasurementTests extends FeelingTestBase {

	static final Instant NOW = kst("2026-10-13T09:15");

	/** 백엔드 커넥션이 쌓아 둔 통계를 Postgres가 반영할 때까지 기다리는 시간(PG 15+ 유휴 반영 간격 10초 + 여유). */
	static final long PG_STAT_FLUSH_WAIT_MS = 12_000;

	@Test
	void measure() throws Exception {
		clock.set(NOW);
		ForecastGrid n1Grid = gridOf(N1);
		ForecastGrid n7Grid = gridOf(N7);

		// 데워 두기: 첫 요청의 HTTP 클라이언트·JIT 준비 비용이 섹션 시간 제한을 넘지 않게 한 번 부르고 날씨 저장분을 비운다
		stubAllSources(n7Grid);
		mvc.perform(get("/api/v1/home").param("neighborhoodId", N7.value())).andExpect(status().isOk());
		WeatherStubs.resetAll(jdbc, redis, server);
		// 부하테스트 모의 날씨(mock-weather.js)처럼 모든 원천이 응답한다: 실황·단기·중기·자외선·측정소·대기질
		stubAllSources(n7Grid);
		stubAllSources(n1Grid);

		// 데이터: 회원 둘(현재 동네 없음 / 현재 동네 N7 + 기기 외출 시각 2개), N7 체감 기록 6건, 인기글 3건(좋아요 2개씩)
		AuthTestClient.Session plain = signup(TemperatureSensitivity.NORMAL);
		AuthTestClient.Session local = signup(TemperatureSensitivity.HEAT_SENSITIVE);
		neighborhoodApi.confirmCurrentNeighborhood(local.memberId(), N7).orElseThrow();
		String[] device = deviceWithDepartureTimes("\"13:00\",\"18:30\"");
		for (int i = 0; i < 6; i++) {
			insertRecord(N7, TemperatureSensitivity.values()[i % 3], NOW.minusSeconds(300 + i), 2 + (i % 4));
		}
		for (int i = 0; i < 3; i++) {
			UUID post = insertPost(plain.memberId().value());
			insertLikes(post, 2);
		}

		List<Scenario> scenarios = List.of(
				new Scenario("S1", "비회원 · 처음 보는 동네(날씨 저장분 없음)",
						get("/api/v1/home").param("neighborhoodId", N7.value()).param("temperatureSensitivity", "NORMAL")),
				new Scenario("S2", "비회원 · 데이터 있는 동네(같은 요청 두 번째)",
						get("/api/v1/home").param("neighborhoodId", N7.value()).param("temperatureSensitivity", "NORMAL")),
				new Scenario("S3", "회원(현재 동네 없음) · 데이터 있는 동네 — 부하테스트 회원 요청과 같은 모양",
						get("/api/v1/home").param("neighborhoodId", N7.value())
							.header(HttpHeaders.AUTHORIZATION, plain.bearer())),
				new Scenario("S4", "회원(현재 동네 = 보는 동네) + 기기 외출 시각 2개 · 데이터 있는 동네 — 앱 실사용 최대 모양",
						get("/api/v1/home").param("neighborhoodId", N7.value())
							.header(HttpHeaders.AUTHORIZATION, local.bearer())
							.header("X-Device-Id", device[0])
							.header("X-Device-Key", device[1])),
				new Scenario("S5", "회원(현재 동네 없음) · 처음 보는 동네(N1, 날씨 저장분 없음)",
						get("/api/v1/home").param("neighborhoodId", N1.value())
							.header(HttpHeaders.AUTHORIZATION, plain.bearer())));

		StringBuilder report = new StringBuilder("# 홈 1건 DB 호출 측정\n\n");
		report.append("- 격자: N1 ").append(n1Grid).append(", N7 ").append(n7Grid).append('\n');
		report.append("- PG 트랜잭션 = 문장이 있는 커밋·롤백 + 자동 커밋 문장(Postgres가 xact_commit으로 세는 단위)\n\n");
		for (Scenario scenario : scenarios) {
			report.append(run(scenario));
		}
		Path out = Path.of("build", "home-db-calls.md");
		Files.createDirectories(out.getParent());
		Files.writeString(out, report, StandardCharsets.UTF_8);
		System.out.println(report);
	}

	private String run(Scenario scenario) throws Exception {
		long before = pgTransactions();
		Recorder.start();
		String body = mvc.perform(scenario.request()).andExpect(status().isOk()).andReturn().getResponse()
			.getContentAsString(StandardCharsets.UTF_8);
		Thread.sleep(1_000); // 응답 뒤 비동기로 이어지는 DB 작업까지 잡는다
		List<Event> events = Recorder.stop();
		long after = pgTransactions();
		long pgDelta = after - before - 1; // before 조회 자신의 트랜잭션 1건을 뺀다
		return Report.of(scenario, events, pgDelta, sectionStatuses(body));
	}

	private static String sectionStatuses(String body) {
		Map<String, Object> view = JsonPath.read(body, "$");
		return view.entrySet()
			.stream()
			.filter(e -> e.getValue() instanceof Map<?, ?> m && m.containsKey("status"))
			.map(e -> e.getKey() + "=" + ((Map<?, ?>) e.getValue()).get("status")
					+ (((Map<?, ?>) e.getValue()).get("failure") == null ? ""
							: "(" + ((Map<?, ?>) e.getValue()).get("failure") + ")"))
			.collect(Collectors.joining(", "));
	}

	/** Postgres가 반영한 이 DB의 커밋+롤백 누계. 다른 커넥션이 쌓아 둔 통계가 반영되도록 기다린 뒤 원본 DataSource로 읽는다. */
	private long pgTransactions() throws Exception {
		Thread.sleep(PG_STAT_FLUSH_WAIT_MS);
		try (Connection c = CountingDataSource.raw().getConnection(); Statement s = c.createStatement()) {
			var rs = s.executeQuery(
					"SELECT xact_commit + xact_rollback FROM pg_stat_database WHERE datname = current_database()");
			rs.next();
			return rs.getLong(1);
		}
	}

	private void stubAllSources(ForecastGrid grid) {
		stubs.observation(grid, kst("2026-10-13T09:00"), 23.5);
		stubs.shortTerm(grid, kst("2026-10-13T08:00"), 24, at -> switch (at.getHour()) {
			case 13 -> Map.of("TMP", "12");
			case 18 -> Map.of("TMP", "23", "PTY", "1", "PCP", "2.0mm");
			default -> Map.of("TMP", "23");
		});
		stubs.stationsNearN7("샘플측정소A", "샘플측정소B");
		stubs.measurement("샘플측정소A", new String[] { "2026-10-13 09:00", "45", "20", "2", "2", "1" });
		stubs.uv(UV_AREA, kst("2026-10-13T06:00"), 2, 4);
		Map<String, Object> land = new java.util.LinkedHashMap<>();
		for (int n = 4; n <= 7; n++) {
			land.put("wf" + n + "Am", "구름많음");
			land.put("wf" + n + "Pm", "흐림");
			land.put("rnSt" + n + "Am", 20);
			land.put("rnSt" + n + "Pm", 30);
		}
		for (int n = 8; n <= 10; n++) {
			land.put("wf" + n, "흐림");
			land.put("rnSt" + n, 30);
		}
		stubs.midLand(MID_LAND_REGION, kst("2026-10-13T06:00"), land);
		Map<String, Object> temperature = new java.util.LinkedHashMap<>();
		for (int n = 4; n <= 10; n++) {
			temperature.put("taMin" + n, 5 + n);
			temperature.put("taMax" + n, 15 + n);
		}
		stubs.midTemperature(MID_TEMPERATURE_REGION, kst("2026-10-13T06:00"), temperature);
	}

	private UUID insertPost(UUID authorId) {
		UUID id = UUID.randomUUID();
		jdbc.sql("INSERT INTO community_post (id, author_id, neighborhood_code, body, created_at) "
				+ "VALUES (:id, :author, :nbr, :body, :at)")
			.param("id", id)
			.param("author", authorId)
			.param("nbr", N7.value())
			.param("body", "측정용 글 " + id)
			.param("at", Timestamp.from(NOW.minusSeconds(600)))
			.update();
		return id;
	}

	private void insertLikes(UUID postId, int count) {
		for (int i = 0; i < count; i++) {
			jdbc.sql("INSERT INTO community_like (post_id, member_id, created_at) VALUES (:p, :m, :at)")
				.param("p", postId)
				.param("m", UUID.randomUUID())
				.param("at", Timestamp.from(NOW.minusSeconds(300)))
				.update();
		}
	}

	private String[] deviceWithDepartureTimes(String times) throws Exception {
		String json = mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders
			.post("/api/v1/notification/devices/confirm")
			.contentType(org.springframework.http.MediaType.APPLICATION_JSON)
			.content("{\"platform\":\"IOS\"}")).andReturn().getResponse().getContentAsString();
		String id = JsonPath.read(json, "$.deviceId");
		String key = JsonPath.read(json, "$.deviceKey");
		mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders
			.put("/api/v1/notification/devices/me/departure-times")
			.header("X-Device-Id", id)
			.header("X-Device-Key", key)
			.contentType(org.springframework.http.MediaType.APPLICATION_JSON)
			.content("{\"departureTimes\":[" + times + "]}")).andExpect(status().isOk());
		return new String[] { id, key };
	}

	record Scenario(String id, String title, MockHttpServletRequestBuilder request) {
	}

	// ── 기록 ──────────────────────────────────────────────────────────────

	enum Kind {
		/** 풀에서 연결을 빌림 */
		CONNECTION,
		/** SQL 실행 */
		SQL,
		/** 트랜잭션 커밋 */
		COMMIT,
		/** 트랜잭션 롤백 */
		ROLLBACK
	}

	/**
	 * @param autoCommit SQL일 때 자동 커밋 모드였는가(그 자체로 Postgres 트랜잭션 1건)
	 * @param statementsInTx 커밋·롤백일 때 그 트랜잭션에서 실행한 SQL 수(0이면 Postgres에 COMMIT이 가지 않는다)
	 */
	record Event(Kind kind, String section, String location, String sql, boolean autoCommit, int statementsInTx,
			String thread) {
	}

	static final class Recorder {

		static volatile boolean on;

		static final Queue<Event> events = new ConcurrentLinkedQueue<>();

		static void start() {
			events.clear();
			on = true;
		}

		static List<Event> stop() {
			on = false;
			return new ArrayList<>(events);
		}

		static void add(Kind kind, String sql, boolean autoCommit, int statementsInTx) {
			if (!on) {
				return;
			}
			List<StackWalker.StackFrame> frames = StackWalker.getInstance().walk(s -> s.toList());
			events.add(new Event(kind, section(frames), location(frames), sql, autoCommit, statementsInTx,
					Thread.currentThread().isVirtual() ? "virtual" : Thread.currentThread().getName()));
		}

		/** HomeComposer 프레임 바로 아래(불린 쪽)의 모듈 메서드로 섹션을 정한다. HomeComposer가 없으면 요청 공통(인증 등). */
		static String section(List<StackWalker.StackFrame> frames) {
			for (int i = 0; i < frames.size(); i++) {
				StackWalker.StackFrame f = frames.get(i);
				if (!f.getClassName().equals("kr.weathertalk.home.internal.HomeComposer")) {
					continue;
				}
				if (f.getMethodName().equals("departure")) {
					return "departure-outfit";
				}
				String callee = null;
				for (int j = i - 1; j >= 0; j--) {
					StackWalker.StackFrame c = frames.get(j);
					// 커밋·연결 대여는 트랜잭션 프록시($$SpringCGLIB) 안에서 일어나 구현 프레임이 없으므로 프록시 프레임의 메서드 이름도 쓴다
					if (c.getClassName().startsWith("kr.weathertalk.") && !c.getClassName().startsWith("kr.weathertalk.home.")) {
						String cls = c.getClassName().replaceAll("\\$\\$.*", "");
						callee = cls.substring(cls.lastIndexOf('.') + 1) + "." + c.getMethodName();
						break;
					}
				}
				String method = callee == null ? "?" : callee.substring(callee.indexOf('.') + 1);
				return switch (method) {
					case "findCurrentObservation" -> "current-weather";
					case "findHourlyForecast" -> "hourly-forecast";
					case "findDailyForecast" -> "daily-forecast";
					case "findSensitivityFeelings", "findCurrentSensitivityFeelings" -> "sensitivity-feelings";
					case "findRecentRecord" -> "feedback-status";
					case "recommend" -> "outfit";
					case "compareWithYesterday", "compareTodayWithYesterday" -> "yesterday-comparison";
					case "findPopularPosts" -> "popular-posts";
					case "findForecastDivergence" -> "divergence";
					case "findCalibrationOffer" -> "calibration-offer";
					case "findFieldReportStatus" -> "field-reports";
					case "findCurrentNeighborhood", "findNeighborhood", "findProfile" -> "본문(" + method + ")";
					default -> "HomeComposer." + f.getMethodName() + " → " + callee;
				};
			}
			return "홈 밖(인증·필터·다른 스레드)";
		}

		/** 가장 깊은 프로젝트 코드 위치(저장소·스토어 메서드). JPA 저장소처럼 프록시면 그 저장소를 부른 서비스 줄이 나온다. */
		static String location(List<StackWalker.StackFrame> frames) {
			for (StackWalker.StackFrame f : frames) {
				String cls = f.getClassName();
				if (cls.startsWith("kr.weathertalk.") && !cls.contains("$$") && !cls.contains("HomeDbCallMeasurementTests")) {
					return cls.substring("kr.weathertalk.".length()) + "." + f.getMethodName() + ":" + f.getLineNumber();
				}
			}
			return "(프로젝트 코드 없음)";
		}

	}

	// ── DataSource 감싸기 ──────────────────────────────────────────────────

	@TestConfiguration(proxyBeanMethods = false)
	static class CountingConfig {

		@Bean
		static BeanPostProcessor countingDataSourcePostProcessor() {
			return new BeanPostProcessor() {
				@Override
				public Object postProcessAfterInitialization(Object bean, String beanName) {
					if (bean instanceof DataSource ds && beanName.equals("dataSource")) {
						return new CountingDataSource(ds);
					}
					return bean;
				}
			};
		}

	}

	static final class CountingDataSource extends DelegatingDataSource {

		private static volatile DataSource raw;

		CountingDataSource(DataSource target) {
			super(target);
			raw = target;
		}

		static DataSource raw() {
			return raw;
		}

		@Override
		public Connection getConnection() throws SQLException {
			return wrap(super.getConnection());
		}

		@Override
		public Connection getConnection(String username, String password) throws SQLException {
			return wrap(super.getConnection(username, password));
		}

		private static Connection wrap(Connection target) throws SQLException {
			Recorder.add(Kind.CONNECTION, null, false, 0);
			return (Connection) Proxy.newProxyInstance(Connection.class.getClassLoader(),
					new Class<?>[] { Connection.class }, new ConnectionHandler(target));
		}

	}

	static final class ConnectionHandler implements InvocationHandler {

		private final Connection target;

		private boolean autoCommit;

		private int statementsInTx;

		ConnectionHandler(Connection target) throws SQLException {
			this.target = target;
			this.autoCommit = target.getAutoCommit();
		}

		@Override
		public Object invoke(Object proxy, Method method, Object[] args) throws Throwable {
			String name = method.getName();
			switch (name) {
				case "setAutoCommit" -> autoCommit = (Boolean) args[0];
				case "commit" -> {
					Recorder.add(Kind.COMMIT, null, false, statementsInTx);
					statementsInTx = 0;
				}
				case "rollback" -> {
					if (args == null) {
						Recorder.add(Kind.ROLLBACK, null, false, statementsInTx);
						statementsInTx = 0;
					}
				}
				default -> {
				}
			}
			Object result = call(method, target, args);
			if (result instanceof Statement statement && (name.startsWith("prepare") || name.equals("createStatement"))) {
				String sql = name.startsWith("prepare") ? (String) args[0] : null;
				Class<?> type = name.equals("prepareCall") ? java.sql.CallableStatement.class
						: name.equals("prepareStatement") ? java.sql.PreparedStatement.class : Statement.class;
				return Proxy.newProxyInstance(Connection.class.getClassLoader(), new Class<?>[] { type },
						new StatementHandler(statement, sql, this));
			}
			return result;
		}

		void executed(String sql) {
			if (!autoCommit) {
				statementsInTx++;
			}
			Recorder.add(Kind.SQL, sql, autoCommit, 0);
		}

	}

	static final class StatementHandler implements InvocationHandler {

		private final Statement target;

		private final String sql;

		private final ConnectionHandler connection;

		StatementHandler(Statement target, String sql, ConnectionHandler connection) {
			this.target = target;
			this.sql = sql;
			this.connection = connection;
		}

		@Override
		public Object invoke(Object proxy, Method method, Object[] args) throws Throwable {
			if (method.getName().startsWith("execute")) {
				String executed = args != null && args.length > 0 && args[0] instanceof String s ? s : sql;
				connection.executed(executed);
			}
			return call(method, target, args);
		}

	}

	private static Object call(Method method, Object target, Object[] args) throws Throwable {
		try {
			return method.invoke(target, args);
		}
		catch (InvocationTargetException e) {
			throw e.getCause();
		}
	}

	// ── 보고서 ─────────────────────────────────────────────────────────────

	static final class Report {

		static String of(Scenario scenario, List<Event> events, long pgDelta, String statuses) {
			StringBuilder out = new StringBuilder();
			out.append("## ").append(scenario.id()).append(" ").append(scenario.title()).append("\n\n");
			out.append("- 섹션 상태: ").append(statuses).append('\n');
			Totals all = Totals.of(events);
			out.append("- 합계: 연결 대여 ").append(all.connections).append(" / SQL ").append(all.sql)
				.append(" / 커밋·롤백 호출 ").append(all.txCalls).append(" / 자동 커밋 문장 ").append(all.autoCommitSql)
				.append(" / **PG 트랜잭션(JDBC 집계) ").append(all.pgTx()).append("** / PG 트랜잭션(pg_stat_database 증가분) ")
				.append(pgDelta).append("\n\n");
			out.append("| 섹션 | 연결 대여 | SQL | 커밋·롤백 호출 | 자동 커밋 문장 | PG 트랜잭션 |\n|---|---|---|---|---|---|\n");
			Map<String, List<Event>> bySection = new TreeMap<>(
					events.stream().collect(Collectors.groupingBy(Event::section)));
			bySection.forEach((section, list) -> {
				Totals t = Totals.of(list);
				out.append("| ").append(section).append(" | ").append(t.connections).append(" | ").append(t.sql)
					.append(" | ").append(t.txCalls).append(" | ").append(t.autoCommitSql).append(" | ").append(t.pgTx())
					.append(" |\n");
			});
			out.append("\n<details><summary>SQL 위치</summary>\n\n| 섹션 | 위치 | 종류 | 횟수 | SQL 앞부분 |\n|---|---|---|---|---|\n");
			Function<Event, String> key = e -> e.section() + "|" + e.location() + "|" + e.kind()
					+ (e.kind() == Kind.SQL ? (e.autoCommit() ? "(자동커밋)" : "(트랜잭션 안)") : "")
					+ (e.kind() == Kind.COMMIT && e.statementsInTx() == 0 ? "(빈 트랜잭션)" : "") + "|"
					+ Optional.ofNullable(e.sql()).map(s -> s.replaceAll("\\s+", " ").replace("|", "/"))
						.map(s -> s.length() > 110 ? s.substring(0, 110) + "…" : s)
						.orElse("");
			Map<String, Long> grouped = new TreeMap<>(events.stream().collect(Collectors.groupingBy(key, Collectors.counting())));
			grouped.forEach((k, n) -> {
				String[] p = k.split("\\|", -1);
				out.append("| ").append(p[0]).append(" | `").append(p[1]).append("` | ").append(p[2]).append(" | ")
					.append(n).append(" | ").append(p[3].isEmpty() ? "" : "`" + p[3] + "`").append(" |\n");
			});
			out.append("\n</details>\n\n");
			return out.toString();
		}

	}

	record Totals(long connections, long sql, long txCalls, long autoCommitSql, long nonEmptyTx) {

		static Totals of(List<Event> events) {
			return new Totals(count(events, e -> e.kind() == Kind.CONNECTION), count(events, e -> e.kind() == Kind.SQL),
					count(events, e -> e.kind() == Kind.COMMIT || e.kind() == Kind.ROLLBACK),
					count(events, e -> e.kind() == Kind.SQL && e.autoCommit()),
					count(events, e -> (e.kind() == Kind.COMMIT || e.kind() == Kind.ROLLBACK) && e.statementsInTx() > 0));
		}

		long pgTx() {
			return autoCommitSql + nonEmptyTx;
		}

		private static long count(List<Event> events, java.util.function.Predicate<Event> p) {
			return events.stream().filter(p).count();
		}

	}

}
