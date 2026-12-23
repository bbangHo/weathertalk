// 빌드 대상별로 켜고 끄는 기능(스토어 앱). 앱인토스 빌드는 features.ait.ts가 대신한다.

/** 푸시 알림 구독(FCM). 앱에 푸시 토큰을 받는 코드가 아직 없어 숨긴다. 붙이면 true로 바꾸고 안내 문구(signOut.ts)를 되돌린다. */
export const PUSH_NOTIFICATIONS_ENABLED: boolean = false;

export const IS_TOSS_MINIAPP: boolean = false;
