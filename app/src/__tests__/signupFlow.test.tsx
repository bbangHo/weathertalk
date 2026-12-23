// 07 §3 가입 유도 → SCR-10 → 복귀 (실제 src/app 라우트, 전역 fetch·위치는 가짜)
// 홈 체감 피드백(비회원) → 가입 시트 → 개발 로그인 → 신규 가입/기존 회원/재동의/티켓 무효 → 입력 복원(자동 제출 없음)
import AsyncStorage from '@react-native-async-storage/async-storage';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import * as Location from 'expo-location';
import { renderRouter, screen } from 'expo-router/testing-library';
import * as SecureStore from 'expo-secure-store';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import type { LoginResponse, TermsResponse } from '@/auth/api';
import { signupSheet } from '@/auth/signupSheet';
import { SignupScreen } from '@/auth/SignupScreen';
import { termsStatus } from '@/auth/termsStatus';
import { homeCache } from '@/home/homeCache';
import { viewingStore } from '@/neighborhood/viewingStore';
import { pendingActionStore, restoredActions } from '@/pending/pendingAction';
import { openExternalLink } from '@/platform/openExternalLink';
import { sessionStore } from '@/session/sessionStore';
import { generalStore } from '@/storage';
import { type FakeCall, jsonResponse, problem } from '@/test-utils/apiClient';
import { installFetch, pathOf } from '@/test-utils/globalFetch';
import { homeView, sensitivityFeelingsOk } from '@/test-utils/homeFixtures';

const APP_DIR = 'src/app';
jest.setTimeout(30000);

let mockIsTossMiniApp = false;
jest.mock('@/platform/features', () => ({
  __esModule: true,
  PUSH_NOTIFICATIONS_ENABLED: true,
  get IS_TOSS_MINIAPP() { return mockIsTossMiniApp; },
}));
jest.mock('@/platform/openExternalLink', () => ({ openExternalLink: jest.fn().mockResolvedValue(undefined) }));

// 기기 안 동네 판정은 이 테스트의 가상 동네 N1(역삼1동)로 둔다 — 서버로는 아무것도 보내지 않는다.
jest.mock('@/location/localNeighborhood', () => ({
  locateLocally: () => ({
    id: 'N1',
    sidoName: '서울특별시',
    sigunguName: '강남구',
    eupmyeondongName: '역삼1동',
    fullName: '서울특별시 강남구 역삼1동',
    shortName: '강남구 역삼1동',
  }),
}));

const mockedLocation = Location as jest.Mocked<typeof Location>;
const granted = { status: 'granted', granted: true, canAskAgain: true, expires: 'never' } as never;

const service: TermsResponse = {
  kind: 'SERVICE',
  version: 1,
  title: '서비스 이용약관',
  required: true,
  effectiveAt: '2026-10-01T00:00:00Z',
  contentUrl: null,
};

const issuedTokens = {
  accessToken: 'access-new',
  accessTokenExpiresAt: '2026-10-16T00:00:00Z',
  refreshToken: 'refresh-new',
  refreshTokenExpiresAt: '2026-11-16T00:00:00Z',
};

function registered(overrides: Partial<NonNullable<LoginResponse['member']>> = {}): LoginResponse {
  return {
    registered: true,
    tokens: issuedTokens,
    member: {
      memberId: 'm1',
      nickname: '맑은하늘12',
      temperatureSensitivity: 'NORMAL',
      termsReagreementRequired: false,
      termsToReagree: [],
      ...overrides,
    },
    signupTicket: null,
    terms: null,
  };
}

const profile = (reagree: boolean) => ({
  memberId: 'm1',
  nickname: '맑은하늘12',
  temperatureSensitivity: 'NORMAL',
  email: null,
  providers: ['DEV'],
  nicknameChangeAvailableAt: null,
  termsReagreementRequired: reagree,
  termsToReagree: reagree ? [service] : [],
});

const home = homeView({
  sensitivityFeelings: sensitivityFeelingsOk(),
  personal: { highlightedGroup: 'NORMAL', basisGroup: 'NORMAL', selectionSuggested: false },
});

type Route = (call: FakeCall, url: URL) => Response | undefined;

function server(route: Route) {
  return installFetch((call) => {
    const url = new URL(call.url);
    const custom = route(call, url);
    if (custom) {
      return custom;
    }
    if (url.pathname === '/api/v1/home') {
      return jsonResponse(200, home);
    }
    return problem(503, 'TEMPORARILY_UNAVAILABLE');
  });
}

beforeEach(async () => {
  mockIsTossMiniApp = false;
  jest.mocked(openExternalLink).mockClear();
  await AsyncStorage.clear();
  (SecureStore as unknown as { __store: Map<string, string> }).__store.clear();
  sessionStore.becomeGuest();
  termsStatus.reset();
  signupSheet.setMounted(false);
  restoredActions.reset();
  viewingStore.reset();
  homeCache.clearMemory();
  mockedLocation.getForegroundPermissionsAsync.mockResolvedValue(granted);
  // 현재 동네 N1을 방금 판정한 비회원 기기, 민감도는 '보통'
  await generalStore.set('onboardingCompleted', true);
  await generalStore.set('lastViewedNeighborhood', { neighborhoodId: 'N1' });
  await generalStore.set('currentNeighborhood', { neighborhoodId: 'N1', resolvedAt: new Date().toISOString() });
  await generalStore.set('guestTemperatureSensitivity', 'NORMAL');
});

describe('토스 약관 보기와 동의', () => {
  function renderReagreement(terms: TermsResponse[]) {
    mockIsTossMiniApp = true;
    termsStatus.update(true, terms);
    return render(
      <QueryClientProvider client={new QueryClient()}>
        <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } }}>
          <SignupScreen mode="reagree" />
        </SafeAreaProvider>
      </QueryClientProvider>,
    );
  }

  it('Android용 2판을 받으면 토스용 3판 두 문서를 미리 보여주고 동의 버튼을 숨긴다', () => {
    const view = renderReagreement([
      { ...service, version: 2, contentUrl: 'https://bbangho-server.duckdns.org/legal/terms-google' },
    ]);
    fireEvent.press(view.getByText('이용약관 3판 보기'));
    fireEvent.press(view.getByText('개인정보 처리방침 3판 보기'));
    expect(openExternalLink).toHaveBeenNthCalledWith(1, 'https://weather-talk.shop/legal/terms');
    expect(openExternalLink).toHaveBeenNthCalledWith(2, 'https://weather-talk.shop/legal/privacy');
    expect(view.queryByTestId('terms-submit')).toBeNull();
  });

  it.each([
    'https://weather-talk.shop/legal/terms',
    'https://bbangho-server.duckdns.org/legal/terms',
  ])('서버가 토스용 3판을 활성화하면 %s를 열고 같은 버전으로 제출할 수 있다', (url) => {
    const view = renderReagreement([{ ...service, version: 3, contentUrl: url }]);
    fireEvent.press(view.getByRole('link'));
    expect(openExternalLink).toHaveBeenCalledWith(url);
    expect(view.getByTestId('terms-submit')).toBeDisabled();
    fireEvent.press(view.getByTestId('terms-SERVICE'));
    expect(view.getByTestId('terms-submit')).toBeEnabled();
  });
});

async function openSignupFromFeedback() {
  await renderRouter(APP_DIR);
  fireEvent.press(await screen.findByTestId('feedback-COLDER'));
  await waitFor(() => expect(screen).toHavePathname('/signup'));
  await expect(pendingActionStore.load()).resolves.toMatchObject({
    kind: 'feedback',
    route: '/',
    neighborhoodId: 'N1',
    payload: { answer: 'COLDER', group: 'NORMAL', temperatureTag: 'JUST_RIGHT' },
  });
}

async function devLogin(id = 'tester1') {
  fireEvent.changeText(await screen.findByTestId('dev-login-id'), id);
  fireEvent.press(screen.getByTestId('dev-login-submit'));
}

const feedbackPosts = (calls: FakeCall[]) => calls.filter((call) => pathOf(call) === '/api/v1/feeling/feedbacks');

describe('가입 유도 (07 §3)', () => {
  it('비회원 피드백은 보류 행동을 저장하고 가입 시트를 연다. 취소하면 보류 행동만 지운다', async () => {
    const { calls } = server(() => undefined);
    await openSignupFromFeedback();
    // 제공자 버튼은 준비 중(A5), 개발 빌드에는 개발 로그인
    expect(screen.getByText('카카오로 시작하기 (준비 중)')).toBeTruthy();
    expect(screen.getByTestId('dev-login')).toBeTruthy();

    fireEvent.press(screen.getByTestId('signup-cancel'));

    await waitFor(() => expect(screen).toHavePathname('/'));
    await expect(pendingActionStore.load()).resolves.toBeNull();
    expect(feedbackPosts(calls)).toHaveLength(0);
  });

  it('신규 가입: 약관 + 민감도(기기 값 미리 선택) 한 화면 → 닉네임 안내 → 복귀, 피드백은 자동 제출하지 않는다', async () => {
    const { calls } = server((call, url) => {
      if (url.pathname === '/api/v1/dev/login') {
        return jsonResponse(200, {
          registered: false,
          tokens: null,
          member: null,
          signupTicket: { ticket: 'ticket-1', expiresAt: '2026-10-15T01:00:00Z' },
          terms: [service],
        });
      }
      if (url.pathname === '/api/v1/signup') {
        return jsonResponse(200, registered());
      }
      if (url.pathname === '/api/v1/members/me') {
        return jsonResponse(200, profile(false));
      }
      return undefined;
    });
    await openSignupFromFeedback();
    await devLogin();

    expect(await screen.findByTestId('signup-terms')).toBeTruthy();
    expect(screen.getByTestId('signup-sensitivity')).toBeTruthy();
    await waitFor(() => expect(screen.getByTestId('sensitivity-NORMAL').props.accessibilityState.selected).toBe(true));
    // 원클릭: 체크하지 않아도 버튼 하나로 필수 약관에 동의하고 가입한다(민감도는 '보통'이 미리 골라져 있다)
    expect(screen.getByTestId('signup-submit').props.accessibilityState.disabled).toBeFalsy();
    // 가입 전 피드백(체감 답)을 이어서 남긴다는 문구
    expect(screen.getByText('모두 동의하고 체감 답 남기기')).toBeTruthy();
    expect(screen.getByText(/만 14세 이상/)).toBeTruthy();
    fireEvent.press(screen.getByTestId('signup-submit'));

    expect(await screen.findByText("닉네임은 '맑은하늘12'이에요. 마이페이지에서 바꿀 수 있어요.")).toBeTruthy();
    const signupCall = calls.find((call) => pathOf(call) === '/api/v1/signup')!;
    expect(signupCall.body).toEqual({
      signupTicket: 'ticket-1',
      agreements: [{ kind: 'SERVICE', version: 1, agreed: true }],
      temperatureSensitivity: 'NORMAL',
    });
    expect(calls.find((call) => pathOf(call) === '/api/v1/dev/login')!.body).toEqual({ providerUserId: 'tester1', email: null });
    expect(sessionStore.getState().status).toBe('member');
    // 로그인 직후: 기기 확인 → (관심 동네 없음) → 현재 동네 판정(기기 안에서만, 서버로 보내지 않음)
    const paths = calls.map(pathOf);
    expect(paths).toContain('/api/v1/notification/devices/confirm');
    // 직접 고른 내 동네는 가입 직후 계정에 맞춘다
    expect(paths).toContain('/api/v1/members/me/current-neighborhood');
    await expect(generalStore.get('guestTemperatureSensitivity')).resolves.toBeNull();

    fireEvent.press(screen.getByTestId('signup-ack'));

    await waitFor(() => expect(screen).toHavePathname('/'));
    expect(await screen.findByTestId('feedback-restored')).toBeTruthy();
    expect(screen.getByText(/가입 전에 '더 추워요'를 골랐어요/)).toBeTruthy();
    expect(feedbackPosts(calls)).toHaveLength(0);
    await expect(pendingActionStore.load()).resolves.toBeNull();
  });

  it('가입 티켓이 무효면 로그인 단계로 돌아가 사유를 보여준다', async () => {
    server((_call, url) => {
      if (url.pathname === '/api/v1/dev/login') {
        return jsonResponse(200, {
          registered: false,
          tokens: null,
          member: null,
          signupTicket: { ticket: 'old', expiresAt: '2026-10-15T01:00:00Z' },
          terms: [service],
        });
      }
      if (url.pathname === '/api/v1/signup') {
        return problem(401, 'SIGNUP_TICKET_INVALID');
      }
      return undefined;
    });
    await openSignupFromFeedback();
    await devLogin();
    fireEvent.press(await screen.findByTestId('terms-SERVICE'));
    fireEvent.press(screen.getByTestId('sensitivity-NORMAL'));
    fireEvent.press(screen.getByTestId('signup-submit'));

    expect(await screen.findByText('SIGNUP_TICKET_INVALID 안내')).toBeTruthy();
    expect(screen.getByTestId('dev-login')).toBeTruthy();
    expect(sessionStore.getState().status).toBe('guest');
  });

  it('기존 회원은 바로 복귀하고, 재동의가 필요하면 바뀐 약관을 먼저 보여준다. "나중에"면 쓰기는 다시 시트를 연다', async () => {
    const { calls } = server((_call, url) => {
      if (url.pathname === '/api/v1/dev/login') {
        return jsonResponse(200, registered({ termsReagreementRequired: true, termsToReagree: [service] }));
      }
      if (url.pathname === '/api/v1/members/me') {
        return jsonResponse(200, profile(true));
      }
      return undefined;
    });
    await openSignupFromFeedback();
    await devLogin();

    expect(await screen.findByText('약관이 바뀌었어요')).toBeTruthy();
    expect(screen.getByText('[필수] 서비스 이용약관')).toBeTruthy();
    fireEvent.press(screen.getByTestId('terms-secondary'));

    await waitFor(() => expect(screen).toHavePathname('/'));
    expect(sessionStore.getState().status).toBe('member');
    expect(await screen.findByTestId('feedback-restored')).toBeTruthy();

    // 재동의 전 쓰기 → 재동의 시트, 서버로 보내지 않는다(§2 규칙 12)
    fireEvent.press(await screen.findByTestId('feedback-RIGHT'));
    await waitFor(() => expect(screen).toHavePathname('/signup'));
    expect(await screen.findByText('약관이 바뀌었어요')).toBeTruthy();
    expect(feedbackPosts(calls)).toHaveLength(0);
    await expect(pendingActionStore.load()).resolves.toMatchObject({ kind: 'feedback', payload: { answer: 'RIGHT' } });
  });
});

describe('개발 전용 로그인 노출 (07 §4 규칙 4)', () => {
  function renderSignup(devEntryEnabled: boolean) {
    const client = new QueryClient();
    return render(
      <QueryClientProvider client={client}>
        <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } }}>
          <SignupScreen mode="signup" devEntryEnabled={devEntryEnabled} />
        </SafeAreaProvider>
      </QueryClientProvider>,
    );
  }

  it('DEV_ENTRY_ENABLED=false면 개발 로그인이 없다', () => {
    const view = renderSignup(false);
    expect(view.queryByTestId('dev-login')).toBeNull();
    expect(view.getByText('구글로 시작하기 (준비 중)')).toBeTruthy();
    view.unmount();
  });

  it('개발 빌드면 보인다', () => {
    const view = renderSignup(true);
    expect(view.getByTestId('dev-login')).toBeTruthy();
    view.unmount();
  });
});

describe('빌드 대상별 로그인 수단 (앱인토스: 토스 식별키)', () => {
  it('쓸 수 있는 로그인 버튼을 누르면 그 제공자로 로그인하고, 처음이면 약관 단계로 간다', async () => {
    const login = jest.fn(async () => ({
      registered: false,
      tokens: null,
      member: null,
      signupTicket: { ticket: 't1', expiresAt: '2026-10-16T00:00:00Z' },
      terms: [service],
    }));
    const client = new QueryClient();
    const view = render(
      <QueryClientProvider client={client}>
        <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } }}>
          <SignupScreen
            mode="signup"
            devEntryEnabled={false}
            providerButtons={[{ key: 'toss', title: '토스로 계속하기', login }]}
          />
        </SafeAreaProvider>
      </QueryClientProvider>,
    );

    expect(view.queryByText('구글로 시작하기 (준비 중)')).toBeNull();
    fireEvent.press(view.getByTestId('provider-toss'));

    expect(await view.findByText('거의 다 됐어요')).toBeTruthy();
    expect(login).toHaveBeenCalledTimes(1);
    view.unmount();
  });

  it('제공자 화면을 닫으면(null) 오류 없이 시트에 남고, 실패하면 오류 문구를 띄운다', async () => {
    const login = jest.fn<Promise<null>, []>(async () => null);
    const client = new QueryClient();
    const view = render(
      <QueryClientProvider client={client}>
        <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } }}>
          <SignupScreen mode="signup" devEntryEnabled={false} providerButtons={[{ key: '카카오', title: '카카오로 시작하기', login }]} />
        </SafeAreaProvider>
      </QueryClientProvider>,
    );

    fireEvent.press(view.getByTestId('provider-카카오'));
    await waitFor(() => expect(login).toHaveBeenCalledTimes(1));
    expect(view.queryByText('로그인하지 못했어요. 다시 시도해 주세요.')).toBeNull();
    expect(view.getByTestId('provider-카카오')).toBeTruthy();

    login.mockRejectedValueOnce(new Error('KOE101'));
    fireEvent.press(view.getByTestId('provider-카카오'));
    expect(await view.findByText('로그인하지 못했어요. 다시 시도해 주세요.')).toBeTruthy();
    view.unmount();
  });
});
