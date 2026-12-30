package kr.weathertalk.shared.lock;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.util.concurrent.CompletableFuture;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.transaction.support.TransactionTemplate;

import kr.weathertalk.IntegrationTest;

/**
 * 트랜잭션 범위 잠금. PostgreSQL pg_advisory_xact_lock을 대신하므로 같은 의미를 지켜야 한다:
 * 같은 키는 앞 트랜잭션이 커밋·롤백할 때까지 기다리고, 다른 키는 기다리지 않는다.
 */
@IntegrationTest
class TransactionLockStoreTests {

	@Autowired
	TransactionLockStore locks;

	@Autowired
	TransactionTemplate tx;

	@Test
	void sameKeyWaitsUntilHolderCommits() throws Exception {
		CountDownLatch held = new CountDownLatch(1);
		CountDownLatch release = new CountDownLatch(1);
		CompletableFuture<Void> holder = CompletableFuture.runAsync(() -> tx.executeWithoutResult(s -> {
			locks.lock("test:same");
			held.countDown();
			await(release);
		}));
		assertThat(held.await(10, TimeUnit.SECONDS)).isTrue();

		CompletableFuture<Void> waiter = CompletableFuture.runAsync(() -> tx.executeWithoutResult(s -> locks.lock("test:same")));
		Thread.sleep(500);
		assertThat(waiter).as("앞 트랜잭션이 잡고 있는 동안은 기다린다").isNotDone();

		release.countDown();
		holder.get(10, TimeUnit.SECONDS);
		waiter.get(10, TimeUnit.SECONDS);
	}

	@Test
	void rollbackReleasesTheLock() throws Exception {
		CountDownLatch held = new CountDownLatch(1);
		CountDownLatch release = new CountDownLatch(1);
		CompletableFuture<Void> holder = CompletableFuture.runAsync(() -> tx.executeWithoutResult(s -> {
			locks.lock("test:rollback");
			held.countDown();
			await(release);
			throw new IllegalStateException("롤백");
		}));
		assertThat(held.await(10, TimeUnit.SECONDS)).isTrue();
		CompletableFuture<Void> waiter = CompletableFuture
			.runAsync(() -> tx.executeWithoutResult(s -> locks.lock("test:rollback")));
		Thread.sleep(500);
		assertThat(waiter).isNotDone();

		release.countDown();
		assertThatThrownBy(() -> holder.get(10, TimeUnit.SECONDS)).hasRootCauseMessage("롤백");
		waiter.get(10, TimeUnit.SECONDS);
	}

	@Test
	void differentKeysDoNotWait() throws Exception {
		CountDownLatch held = new CountDownLatch(1);
		CountDownLatch release = new CountDownLatch(1);
		CompletableFuture<Void> holder = CompletableFuture.runAsync(() -> tx.executeWithoutResult(s -> {
			locks.lock("test:a");
			held.countDown();
			await(release);
		}));
		assertThat(held.await(10, TimeUnit.SECONDS)).isTrue();
		try {
			CompletableFuture.runAsync(() -> tx.executeWithoutResult(s -> locks.lock("test:b"))).get(5, TimeUnit.SECONDS);
		}
		finally {
			release.countDown();
			holder.get(10, TimeUnit.SECONDS);
		}
	}

	private static void await(CountDownLatch latch) {
		try {
			latch.await(10, TimeUnit.SECONDS);
		}
		catch (InterruptedException e) {
			Thread.currentThread().interrupt();
		}
	}

}
