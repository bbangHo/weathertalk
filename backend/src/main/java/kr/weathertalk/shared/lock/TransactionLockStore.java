package kr.weathertalk.shared.lock;

import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

/**
 * 트랜잭션 범위 잠금. 같은 키를 잡은 다른 트랜잭션이 커밋·롤백할 때까지 기다린다(PostgreSQL pg_advisory_xact_lock 대체).
 * <p>
 * 키를 미리 넣어 둔 칸(shared_tx_lock, V1__baseline.sql) 하나로 접어 그 행을 {@code SELECT ... FOR UPDATE}로 잡는다. 행 잠금이라 커밋·롤백 때
 * 저절로 풀린다. MySQL GET_LOCK은 세션(커넥션) 범위라 풀로 돌아간 커넥션에 잠금이 남을 수 있어 쓰지 않는다.
 * <p>
 * 기다림은 innodb_lock_wait_timeout(기본 50초)을 넘으면 예외로 끝난다(PostgreSQL은 끝없이 기다렸다).
 * <p>
 * shortcut: 서로 다른 키가 같은 칸에 들어가면 잠시 함께 기다린다(4096칸). 한 트랜잭션이 키 두 개를 잡는 곳(현장 제보)에서는
 * 드물게 교착이 날 수 있고 MySQL이 한쪽을 되돌린다. 경합이 보이면 칸 수를 늘린다.
 */
@Repository
public class TransactionLockStore {

	static final int SLOTS = 4096;

	private final JdbcClient jdbc;

	TransactionLockStore(JdbcClient jdbc) {
		this.jdbc = jdbc;
	}

	/** 지금 트랜잭션이 끝날 때까지 이 키를 잡는다. 트랜잭션 밖에서 부르면 바로 풀리므로 막는다. */
	@Transactional(propagation = Propagation.MANDATORY)
	public void lock(String key) {
		jdbc.sql("SELECT slot FROM shared_tx_lock WHERE slot = :slot FOR UPDATE")
			.param("slot", Math.floorMod(key.hashCode(), SLOTS))
			.query(Integer.class)
			.single();
	}

}
