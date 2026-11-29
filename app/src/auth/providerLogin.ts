// 가입 화면의 로그인 수단 버튼(스토어 앱 네이티브). 웹은 providerLogin.web.ts, 앱인토스 빌드는 providerLogin.ait.ts가 대신한다(같은 내보내기).
// Android: 카카오(접근 토큰)·구글(ID 토큰 + 서버 인가 코드)을 서버 POST /api/v1/auth/login으로 보낸다(01 FR-MEM-02, BR-MEM-03).
// 앱 키가 빌드에 없으면 그 버튼은 "준비 중"으로 남는다. iOS(애플 포함)는 아직 "준비 중".
import { GoogleSignin, isCancelledResponse } from '@react-native-google-signin/google-signin';
import { login as kakaoLogin } from '@react-native-seoul/kakao-login';
import { Platform } from 'react-native';

import type { ApiClient } from '@/api/client';

import { type LoginResponse, loginWithProvider } from './api';

export type ProviderButton = {
  key: string;
  title: string;
  /** 제공자 로그인. 이용자가 취소하면 null. login 자체가 null이면 아직 쓸 수 없어 버튼을 끈다 */
  login: ((api: ApiClient) => Promise<LoginResponse | null>) | null;
};

type ProviderKeys = { kakaoAppKey?: string; googleWebClientId?: string; os?: typeof Platform.OS };

function present(value: string | undefined): string | undefined {
  return value?.trim() || undefined;
}

// shortcut: 카카오 SDK는 취소를 코드 없이 메시지("...cancel...")로만 넘긴다. 라이브러리가 코드를 주면 그걸로 바꾼다.
function isKakaoCancel(error: unknown): boolean {
  return error instanceof Error && /cancel/i.test(error.message);
}

async function loginWithKakao(api: ApiClient): Promise<LoginResponse | null> {
  let accessToken: string;
  try {
    ({ accessToken } = await kakaoLogin());
  } catch (error) {
    if (isKakaoCancel(error)) {
      return null;
    }
    throw error;
  }
  return loginWithProvider(api, 'KAKAO', accessToken);
}

function googleLogin(webClientId: string) {
  return async (api: ApiClient): Promise<LoginResponse | null> => {
    // offlineAccess: 서버가 웹 클라이언트로 교환할 서버 인가 코드를 함께 받는다(탈퇴 때 토큰 철회용).
    GoogleSignin.configure({ webClientId, offlineAccess: true });
    await GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true });
    const response = await GoogleSignin.signIn();
    if (isCancelledResponse(response)) {
      return null;
    }
    const { idToken, serverAuthCode } = response.data;
    if (!idToken) {
      throw new Error('구글 ID 토큰 없음');
    }
    return loginWithProvider(api, 'GOOGLE', idToken, serverAuthCode);
  };
}

function off(name: string): ProviderButton {
  return { key: name, title: `${name}로 시작하기 (준비 중)`, login: null };
}

export function providerButtons({
  kakaoAppKey,
  googleWebClientId,
  os = Platform.OS,
}: ProviderKeys): ProviderButton[] {
  if (os !== 'android') {
    return (os === 'ios' ? ['카카오', '애플', '구글'] : ['카카오', '구글']).map(off);
  }
  return [
    kakaoAppKey ? { key: '카카오', title: '카카오로 시작하기', login: loginWithKakao } : off('카카오'),
    googleWebClientId ? { key: '구글', title: '구글로 시작하기', login: googleLogin(googleWebClientId) } : off('구글'),
  ];
}

// Expo는 process.env.EXPO_PUBLIC_* 를 정적으로 치환하므로 이 형태로 읽는다.
export const PROVIDER_BUTTONS: ProviderButton[] = providerButtons({
  kakaoAppKey: present(process.env.EXPO_PUBLIC_KAKAO_NATIVE_APP_KEY),
  googleWebClientId: present(process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID),
});
