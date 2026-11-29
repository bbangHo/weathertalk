// 웹(Vercel) 빌드의 로그인 수단 버튼: 네이티브 SDK 없이 "준비 중"만 보인다. 앱인토스 빌드는 providerLogin.ait.ts가 먼저 쓰인다.
import type { ProviderButton } from './providerLogin';

export type { ProviderButton } from './providerLogin';

export const PROVIDER_BUTTONS: ProviderButton[] = ['카카오', '구글'].map((name) => ({
  key: name,
  title: `${name}로 시작하기 (준비 중)`,
  login: null,
}));
