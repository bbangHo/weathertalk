package kr.weathertalk.member.internal.domain;

import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;

import jakarta.persistence.LockModeType;

public interface MemberRepository extends JpaRepository<Member, UUID> {

	boolean existsByNickname(String nickname);

	@Query("select m.id from Member m where m.status = kr.weathertalk.member.MemberStatus.PENDING_WITHDRAWAL "
			+ "and m.withdrawnAt <= :before")
	List<UUID> findWithdrawalsDue(Instant before);

	@Lock(LockModeType.PESSIMISTIC_WRITE)
	@Query("select m from Member m where m.id = :id")
	Optional<Member> findByIdForUpdate(UUID id);

}
