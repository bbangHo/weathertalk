package kr.weathertalk.member;

public enum MemberStatus {

	ACTIVE,

	/** 탈퇴를 신청하고 유예 기간이 남은 상태. 다른 모듈에는 탈퇴한 회원처럼 보인다. */
	PENDING_WITHDRAWAL,

	WITHDRAWN

}
