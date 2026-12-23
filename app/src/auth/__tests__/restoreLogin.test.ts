// 탈퇴 30일 유예 중인 계정으로 로그인: 복구할지 묻고, 그러겠다면 restore=true 로 다시 보낸다.
import { Alert } from 'react-native';

import { ApiError } from '@/api/errors';
import type { ApiClient } from '@/api/client';

import { loginWithProvider } from '../api';

const pending = new ApiError({ code: 'WITHDRAWAL_PENDING', status: 409, detail: '탈퇴를 신청한 계정이에요.' });

function answer(label: '복구' | '취소') {
  jest.spyOn(Alert, 'alert').mockImplementation((_title, _message, buttons) => {
    buttons?.find((button) => button.text === label)?.onPress?.();
  });
}

function fakeApi() {
  const post = jest.fn().mockRejectedValueOnce(pending).mockResolvedValue({ registered: true });
  return { api: { post } as unknown as ApiClient, post };
}

describe('탈퇴 유예 계정 로그인', () => {
  afterEach(() => jest.restoreAllMocks());

  it('복구를 고르면 restore 로 다시 로그인하고, 1회용 인가 코드는 다시 보내지 않는다', async () => {
    answer('복구');
    const { api, post } = fakeApi();
    await expect(loginWithProvider(api, 'GOOGLE', 'id-token', 'one-time-code')).resolves.toEqual({ registered: true });
    expect(post.mock.calls[1][1]).toEqual({ provider: 'GOOGLE', token: 'id-token', restore: true });
  });

  it('토큰이 1회용이면 새로 받아 보낸다', async () => {
    answer('복구');
    const { api, post } = fakeApi();
    await loginWithProvider(api, 'TOSS_ANON', 'used-code', null, async () => 'new-code');
    expect(post.mock.calls[1][1]).toEqual({ provider: 'TOSS_ANON', token: 'new-code', restore: true });
  });

  it('취소하면 다시 보내지 않고 null', async () => {
    answer('취소');
    const { api, post } = fakeApi();
    await expect(loginWithProvider(api, 'KAKAO', 'token')).resolves.toBeNull();
    expect(post).toHaveBeenCalledTimes(1);
  });
});
