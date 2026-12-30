package kr.weathertalk.shared.jdbc;

import java.nio.ByteBuffer;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.Collection;
import java.util.Comparator;
import java.util.List;
import java.util.UUID;

/**
 * UUID ↔ BINARY(16). MySQL 드라이버는 UUID를 그대로 바인딩하면 자바 직렬화 바이트를 넣고, 읽을 때 UUID로 바꿔 주지 않는다.
 * 그래서 저장소는 UUID를 넣을 때 {@link #of(UUID)}, 읽을 때 {@link #read(ResultSet, String)}을 쓴다.
 */
public final class UuidBytes {

	private UuidBytes() {
	}

	/** BINARY(16) 열의 정렬 순서(부호 없는 바이트 비교). UUID.compareTo는 부호 있는 long으로 비교해 순서가 다르다. */
	public static final Comparator<UUID> BINARY_ORDER = Comparator
		.comparing((UUID id) -> id.getMostSignificantBits(), Long::compareUnsigned)
		.thenComparing(UUID::getLeastSignificantBits, Long::compareUnsigned);

	public static byte[] of(UUID id) {
		if (id == null) {
			return null;
		}
		return ByteBuffer.allocate(16).putLong(id.getMostSignificantBits()).putLong(id.getLeastSignificantBits()).array();
	}

	/** IN (:ids) 목록용. */
	public static List<byte[]> of(Collection<UUID> ids) {
		return ids.stream().map(UuidBytes::of).toList();
	}

	public static UUID from(byte[] bytes) {
		if (bytes == null) {
			return null;
		}
		ByteBuffer buffer = ByteBuffer.wrap(bytes);
		return new UUID(buffer.getLong(), buffer.getLong());
	}

	public static UUID read(ResultSet rs, String column) throws SQLException {
		return from(rs.getBytes(column));
	}

	public static UUID read(ResultSet rs, int column) throws SQLException {
		return from(rs.getBytes(column));
	}

}
