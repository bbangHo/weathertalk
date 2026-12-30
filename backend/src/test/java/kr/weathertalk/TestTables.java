package kr.weathertalk;

import org.springframework.jdbc.core.simple.JdbcClient;

/** 테스트 사이에 표를 비운다. MySQL TRUNCATE는 표 하나씩만 받고 외래 키가 가리키는 표는 못 비우므로 DELETE를 쓴다. */
public final class TestTables {

	private TestTables() {
	}

	/** 주어진 순서대로 지운다. 외래 키를 가진 표(자식)를 먼저 적는다. */
	public static void clear(JdbcClient jdbc, String... tables) {
		for (String table : tables) {
			jdbc.sql("DELETE FROM " + table).update();
		}
	}

}
