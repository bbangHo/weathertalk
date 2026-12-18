-- 트랜잭션 범위 잠금 칸 (shared.lock.TransactionLockStore). PostgreSQL pg_advisory_xact_lock을 대신한다.
-- 키를 칸 번호(0~4095)로 접어 그 행을 SELECT ... FOR UPDATE로 잡는다. 행 잠금이라 커밋·롤백 때 저절로 풀린다.
-- 칸을 미리 다 넣어 두므로 잠글 때 INSERT가 없다(새 키 INSERT끼리의 교착과 표가 커지는 것을 피한다).
CREATE TABLE shared_tx_lock (
    slot SMALLINT NOT NULL PRIMARY KEY
);
INSERT INTO shared_tx_lock (slot)
WITH d (n) AS (SELECT 0 UNION ALL SELECT 1 UNION ALL SELECT 2 UNION ALL SELECT 3 UNION ALL SELECT 4 UNION ALL SELECT 5
               UNION ALL SELECT 6 UNION ALL SELECT 7 UNION ALL SELECT 8 UNION ALL SELECT 9 UNION ALL SELECT 10
               UNION ALL SELECT 11 UNION ALL SELECT 12 UNION ALL SELECT 13 UNION ALL SELECT 14 UNION ALL SELECT 15)
SELECT a.n * 256 + b.n * 16 + c.n FROM d a CROSS JOIN d b CROSS JOIN d c;
