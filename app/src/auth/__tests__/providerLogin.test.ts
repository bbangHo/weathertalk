// 스토어 앱(Android) 카카오·구글 로그인 버튼: 키 없음 → 준비 중, 성공 → 서버 교환, 취소 → null, 실패 → 그대로 던짐
import type { ApiClient } from '@/api/client';

import { providerButtons } from '../providerLogin';

const mockKakaoLogin = jest.fn();
jest.mock('@react-native-seoul/kakao-login', () => ({ login: () => mockKakaoLogin() }));

const mockSignIn = jest.fn();
const mockConfigure = jest.fn();
jest.mock('@react-native-google-signin/google-signin', () => ({
  GoogleSignin: {
    configure: (options: unknown) => mockConfigure(options),
    hasPlayServices: jest.fn(async () => true),
    signIn: () => mockSignIn(),
  },
  isCancelledResponse: (response: { type: string }) => response.type === 'cancelled',
}));

const loginResponse = { registered: false, tokens: null, member: null, signupTicket: null, terms: null };

function fakeApi() {
  const post = jest.fn(async () => loginResponse);
  return { api: { post } as unknown as ApiClient, post };
}

function buttons() {
  return providerButtons({ kakaoAppKey: 'kakao-key', googleWebClientId: 'web-client', os: 'android' });
}

beforeEach(() => {
  mockKakaoLogin.mockReset();
  mockSignIn.mockReset();
  mockConfigure.mockReset();
});

describe('키가 없으면 준비 중', () => {
  it('Android에서 키가 없는 제공자는 눌리지 않는다', () => {
    const list = providerButtons({ kakaoAppKey: undefined, googleWebClientId: undefined, os: 'android' });
    expect(list.map((b) => [b.key, b.title, b.login])).toEqual([
      ['카카오', '카카오로 시작하기 (준비 중)', null],
      ['구글', '구글로 시작하기 (준비 중)', null],
    ]);
  });

  it('iOS는 키가 있어도 아직 준비 중(애플 포함)', () => {
    const list = providerButtons({ kakaoAppKey: 'k', googleWebClientId: 'g', os: 'ios' });
    expect(list.map((b) => b.key)).toEqual(['카카오', '애플', '구글']);
    expect(list.every((b) => b.login === null)).toBe(true);
  });
});

describe('카카오', () => {
  it('성공하면 카카오 접근 토큰을 서버로 보낸다', async () => {
    mockKakaoLogin.mockResolvedValue({ accessToken: 'kakao-access', idToken: 'ignored' });
    const { api, post } = fakeApi();
    await expect(buttons()[0].login!(api)).resolves.toBe(loginResponse);
    expect(post).toHaveBeenCalledWith('/api/v1/auth/login', { provider: 'KAKAO', token: 'kakao-access' }, { auth: false });
  });

  it('이용자가 취소하면 null이고 서버를 부르지 않는다', async () => {
    mockKakaoLogin.mockRejectedValue(new Error('user cancelled.'));
    const { api, post } = fakeApi();
    await expect(buttons()[0].login!(api)).resolves.toBeNull();
    expect(post).not.toHaveBeenCalled();
  });

  it('다른 실패는 그대로 던져 화면이 오류 문구를 띄운다', async () => {
    mockKakaoLogin.mockRejectedValue(new Error('KOE101'));
    const { api, post } = fakeApi();
    await expect(buttons()[0].login!(api)).rejects.toThrow('KOE101');
    expect(post).not.toHaveBeenCalled();
  });
});

describe('구글', () => {
  it('성공하면 ID 토큰과 서버 인가 코드를 서버로 보낸다', async () => {
    mockSignIn.mockResolvedValue({ type: 'success', data: { idToken: 'id-token', serverAuthCode: 'auth-code' } });
    const { api, post } = fakeApi();
    await expect(buttons()[1].login!(api)).resolves.toBe(loginResponse);
    expect(mockConfigure).toHaveBeenCalledWith({ webClientId: 'web-client', offlineAccess: true });
    expect(post).toHaveBeenCalledWith(
      '/api/v1/auth/login',
      { provider: 'GOOGLE', token: 'id-token', authorizationCode: 'auth-code' },
      { auth: false },
    );
  });

  it('서버 인가 코드가 없으면 토큰만 보낸다', async () => {
    mockSignIn.mockResolvedValue({ type: 'success', data: { idToken: 'id-token', serverAuthCode: null } });
    const { api, post } = fakeApi();
    await buttons()[1].login!(api);
    expect(post).toHaveBeenCalledWith('/api/v1/auth/login', { provider: 'GOOGLE', token: 'id-token' }, { auth: false });
  });

  it('이용자가 취소하면 null이고 서버를 부르지 않는다', async () => {
    mockSignIn.mockResolvedValue({ type: 'cancelled', data: null });
    const { api, post } = fakeApi();
    await expect(buttons()[1].login!(api)).resolves.toBeNull();
    expect(post).not.toHaveBeenCalled();
  });

  it('ID 토큰이 없거나 SDK가 실패하면 던진다', async () => {
    const { api, post } = fakeApi();
    mockSignIn.mockResolvedValue({ type: 'success', data: { idToken: null, serverAuthCode: null } });
    await expect(buttons()[1].login!(api)).rejects.toThrow('구글 ID 토큰 없음');
    mockSignIn.mockRejectedValue(Object.assign(new Error('DEVELOPER_ERROR'), { code: '10' }));
    await expect(buttons()[1].login!(api)).rejects.toThrow('DEVELOPER_ERROR');
    expect(post).not.toHaveBeenCalled();
  });
});
