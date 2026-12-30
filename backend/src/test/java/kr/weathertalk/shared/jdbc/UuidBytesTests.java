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

	/** 첫 바이트가 0x80 이상이면 BINARY(16)에서는 뒤에 오지만 UUID.compareTo에서는 앞에 온다(부호 있는 long). */
	@Test
	void binaryOrderMatchesUnsignedBytes() {
		UUID low = UUID.fromString("7fffffff-ffff-ffff-ffff-ffffffffffff");
		UUID high = UUID.fromString("80000000-0000-0000-0000-000000000000");

		assertThat(high.compareTo(low)).isNegative();
		assertThat(UuidBytes.BINARY_ORDER.compare(high, low)).isPositive();
		assertThat(UuidBytes.BINARY_ORDER.compare(low, low)).isZero();
	}

}
