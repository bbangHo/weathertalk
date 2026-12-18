package kr.weathertalk.shared.jdbc;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.HexFormat;
import java.util.UUID;

import org.junit.jupiter.api.Test;

class UuidBytesTests {

	/** 바이트 순서가 UNHEX(REPLACE('<UUID>', '-', ''))와 같아야 운영 절차 SQL(V1__baseline.sql 관리자 지정)이 같은 행을 찾는다. */
	@Test
	void bytesFollowTextOrderAndRoundTrip() {
		UUID id = UUID.fromString("0f1e2d3c-4b5a-6978-8796-a5b4c3d2e1f0");

		assertThat(HexFormat.of().formatHex(UuidBytes.of(id))).isEqualTo("0f1e2d3c4b5a69788796a5b4c3d2e1f0");
		assertThat(UuidBytes.from(UuidBytes.of(id))).isEqualTo(id);
		assertThat(UuidBytes.of((UUID) null)).isNull();
		assertThat(UuidBytes.from(null)).isNull();
	}

}
