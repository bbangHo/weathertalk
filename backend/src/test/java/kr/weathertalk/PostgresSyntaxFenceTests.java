package kr.weathertalk;

import static org.assertj.core.api.Assertions.assertThat;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;
import java.util.regex.Pattern;
import java.util.stream.Stream;

import org.junit.jupiter.api.Test;

/**
 * MySQL 전환 울타리. 운영 코드와 마이그레이션에서 PostgreSQL 전용 문법을 찾는다.
 * 기준 목록(postgres-syntax-baseline.txt)보다 늘면 실패하고, 줄면 목록을 줄이라고 실패한다(래칫).
 * 전환이 끝나면 기준 목록이 비고, 이후에는 한 줄도 들어올 수 없다.
 * 기준 목록 다시 쓰기: FENCE_UPDATE=1 ./gradlew test --tests '*PostgresSyntaxFenceTests'
 */
class PostgresSyntaxFenceTests {

	static final Path BASELINE = Path.of("src/test/resources/fence/postgres-syntax-baseline.txt");

	static final List<Path> ROOTS = List.of(Path.of("src/main/java"), Path.of("src/main/resources/db/migration"));

	record Rule(String id, Pattern pattern, boolean sqlFilesOnly, String fix) {
		Rule(String id, String regex, boolean sqlFilesOnly, String fix) {
			this(id, Pattern.compile(regex, Pattern.CASE_INSENSITIVE | Pattern.DOTALL), sqlFilesOnly, fix);
		}
	}

	static final List<Rule> RULES = List.of(
			new Rule("on-conflict", "\\bON\\s+CONFLICT\\b", false,
					"무시면 INSERT IGNORE, 갱신이면 INSERT ... ON DUPLICATE KEY UPDATE로 바꾼다. IGNORE는 다른 오류도 삼키니 키 충돌만 나는 문장에만 쓴다."),
			new Rule("returning", "\\bRETURNING\\b", false,
					"MySQL에는 없다. 키는 애플리케이션이 UUID로 만들어 넣고, 바뀐 값이 필요하면 같은 트랜잭션에서 다시 읽는다."),
			new Rule("ilike", "\\bILIKE\\b", false, "LIKE로 바꾼다. MySQL 기본 콜레이션(utf8mb4_0900_ai_ci)은 대소문자를 구분하지 않는다."),
			new Rule("cast-operator",
					// 앞이 대문자로 시작하는 이름이면 자바 메서드 참조(MidLandDay::date)라 뺀다
					"(?-i:(?<![A-Z][A-Za-z0-9_]{0,60}))::\\s*(text|uuid|geography|geometry|int|integer|bigint|date|timestamp|timestamptz|jsonb|json|varchar|numeric|boolean)\\b",
					false, "CAST(값 AS 타입)으로 바꾼다."),
			new Rule("any-array", "=\\s*ANY\\s*\\(", false, "IN (:목록)으로 바꾼다. JdbcClient는 컬렉션 파라미터를 IN 목록으로 펼친다."),
			new Rule("postgis", "\\bST_[A-Za-z]+\\s*\\(|\\bgeography\\b|\\bgeometry\\s*\\(|USING\\s+gist|CREATE\\s+EXTENSION", false,
					"PostGIS는 쓰지 않는다. 거리는 하버사인으로 계산하고(app/src/location/localNeighborhood.ts와 같은 방식), 동네별 대응은 미리 계산해 표로 저장한다."),
			new Rule("jsonb", "\\bjsonb\\b", false, "JSON 타입으로 바꾼다."),
			new Rule("timestamptz", "timestamp\\s+with\\s+time\\s+zone|\\btimestamptz\\b", true,
					"DATETIME(6)으로 바꾸고 UTC로 저장한다(접속 설정 connectionTimeZone=UTC). TIMESTAMP는 2038년까지만 담는다."),
			new Rule("uuid-type", "\\buuid\\b", true, "BINARY(16)으로 바꾼다. JDBC는 UUID를 바이트 16개로 바꿔 넣고 읽는다."),
			new Rule("pg-advisory-lock", "\\bpg_(try_)?advisory(_xact)?_lock(_shared)?\\s*\\(", false,
					"MySQL GET_LOCK은 세션 범위라 커넥션 풀·트랜잭션과 어긋난다. shared.lock.TransactionLockStore.lock(키)로 잠금 표의 행을 "
							+ "SELECT ... FOR UPDATE로 잡는다(커밋·롤백 때 풀린다)."),
			new Rule("pg-hash", "\\bhashtext(extended)?\\s*\\(", false,
					"잠금 키를 해시하려던 것이면 TransactionLockStore.lock(문자열 키)에 그대로 넘긴다. 그 밖에는 SHA2(값, 256)를 쓴다."),
			new Rule("pg-sequence", "\\b(nextval|currval|setval)\\s*\\(", false,
					"MySQL에는 시퀀스가 없다. 한 줄짜리 표에서 UPDATE t SET next_val = LAST_INSERT_ID(next_val + 1); SELECT LAST_INSERT_ID();로 받는다(V1__baseline.sql feeling_mapping_version_seq)."),
			new Rule("gen-random-uuid", "\\bgen_random_uuid\\s*\\(", false,
					"애플리케이션에서 UUID.randomUUID()로 만들어 BINARY(16)으로 바인딩한다."),
			new Rule("partial-index", "CREATE\\s+(UNIQUE\\s+)?INDEX[^;]*?\\bWHERE\\b", true,
					"MySQL에는 부분 인덱스가 없다. 조건일 때만 값을 갖고 아니면 NULL인 생성 컬럼을 만들고 거기에 인덱스를 건다(NULL은 유일성 검사에서 빠진다)."));

	@Test
	void postgresOnlySyntaxDoesNotGrow() throws IOException {
		Map<String, Integer> current = scan();
		if (System.getenv("FENCE_UPDATE") != null) {
			Files.createDirectories(BASELINE.getParent());
			Files.write(BASELINE, current.entrySet().stream().map(e -> e.getKey() + "|" + e.getValue()).toList(),
					StandardCharsets.UTF_8);
			return;
		}
		Map<String, Integer> baseline = readBaseline();

		List<String> grown = new ArrayList<>();
		List<String> shrunk = new ArrayList<>();
		for (String key : union(current, baseline)) {
			int now = current.getOrDefault(key, 0);
			int allowed = baseline.getOrDefault(key, 0);
			if (now > allowed) {
				grown.add(key + " " + allowed + " → " + now + "\n    고치는 법: " + fixOf(key));
			}
			else if (now < allowed) {
				shrunk.add(key + " " + allowed + " → " + now);
			}
		}
		assertThat(grown).as("PostgreSQL 전용 문법이 새로 들어왔다. 기준 목록에 더하지 말고 아래대로 고친다").isEmpty();
		assertThat(shrunk).as("줄었다. 다시 늘지 않게 기준 목록을 줄인다(FENCE_UPDATE=1로 다시 쓴다)").isEmpty();
	}

	@Test
	void everyRuleCatchesItsExample() {
		Map<String, String> examples = pairs("on-conflict", "INSERT ... ON CONFLICT (a) DO NOTHING", "returning",
				"INSERT ... RETURNING id", "ilike", "name ILIKE :q", "cast-operator", ":g::text", "any-array",
				"id = ANY(:ids)", "postgis", "ST_MakePoint(:lon, :lat)", "jsonb", "payload jsonb", "timestamptz",
				"at timestamp with time zone", "uuid-type", "id uuid PRIMARY KEY", "partial-index",
				"CREATE UNIQUE INDEX x ON t (a) WHERE b IS NOT NULL;", "pg-advisory-lock",
				"SELECT pg_advisory_xact_lock(:key)", "pg-hash", "hashtextextended(:key, 0)", "pg-sequence",
				"nextval('seq')", "gen-random-uuid", "DEFAULT gen_random_uuid()");
		for (Rule rule : RULES) {
			assertThat(rule.pattern().matcher(examples.get(rule.id())).find()).as(rule.id()).isTrue();
		}
		assertThat(rule("cast-operator").pattern().matcher("map(String::valueOf)").find()).isFalse();
		assertThat(rule("cast-operator").pattern().matcher("toMap(SourceData.MidLandDay::date, f)").find()).isFalse();
		assertThat(rule("partial-index").pattern().matcher("CREATE INDEX a ON t (b);\nSELECT 1 WHERE 1 = 1;").find())
			.isFalse();
	}

	static Map<String, String> pairs(String... kv) {
		Map<String, String> map = new TreeMap<>();
		for (int i = 0; i < kv.length; i += 2) {
			map.put(kv[i], kv[i + 1]);
		}
		return map;
	}

	static Map<String, Integer> scan() throws IOException {
		Map<String, Integer> counts = new TreeMap<>();
		for (Path root : ROOTS) {
			try (Stream<Path> files = Files.walk(root)) {
				for (Path file : files.filter(Files::isRegularFile).sorted().toList()) {
					String text = Files.readString(file, StandardCharsets.UTF_8);
					boolean sql = file.toString().endsWith(".sql");
					for (Rule rule : RULES) {
						if (rule.sqlFilesOnly() && !sql) {
							continue;
						}
						long n = rule.pattern().matcher(text).results().count();
						if (n > 0) {
							counts.put(file.toString().replace('\\', '/') + "|" + rule.id(), (int) n);
						}
					}
				}
			}
		}
		return counts;
	}

	static Map<String, Integer> readBaseline() throws IOException {
		Map<String, Integer> baseline = new TreeMap<>();
		if (!Files.exists(BASELINE)) {
			return baseline;
		}
		for (String line : Files.readAllLines(BASELINE, StandardCharsets.UTF_8)) {
			if (line.isBlank()) {
				continue;
			}
			int cut = line.lastIndexOf('|');
			baseline.put(line.substring(0, cut), Integer.parseInt(line.substring(cut + 1)));
		}
		return baseline;
	}

	static List<String> union(Map<String, Integer> a, Map<String, Integer> b) {
		TreeMap<String, Integer> all = new TreeMap<>(a);
		all.putAll(b);
		return List.copyOf(all.keySet());
	}

	static String fixOf(String key) {
		return rule(key.substring(key.lastIndexOf('|') + 1)).fix();
	}

	static Rule rule(String id) {
		return RULES.stream().filter(r -> r.id().equals(id)).findFirst().orElseThrow();
	}

}
