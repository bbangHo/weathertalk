import { act, fireEvent, render, screen } from '@testing-library/react-native';

import { openExternalLink } from '@/platform/openExternalLink';

import { TossTermsNotice } from '../components/TossTermsNotice';

let mockIsTossMiniApp = true;
jest.mock('@/platform/features', () => ({
  get IS_TOSS_MINIAPP() { return mockIsTossMiniApp; },
}));
jest.mock('@/platform/openExternalLink', () => ({ openExternalLink: jest.fn().mockResolvedValue(undefined) }));

beforeEach(() => {
  mockIsTossMiniApp = true;
  jest.spyOn(Date, 'now').mockReturnValue(Date.parse('2027-01-03T14:59:59Z'));
  jest.mocked(openExternalLink).mockClear();
});

afterEach(() => jest.restoreAllMocks());

it('시행 전에 토스용 공지에서 두 문서의 공개 주소를 연다', () => {
  render(<TossTermsNotice />);
  fireEvent.press(screen.getByRole('link', { name: '이용약관 3판' }));
  fireEvent.press(screen.getByRole('link', { name: '개인정보 처리방침 3판' }));
  expect(openExternalLink).toHaveBeenNthCalledWith(1, 'https://bbangho-server.duckdns.org/legal/terms');
  expect(openExternalLink).toHaveBeenNthCalledWith(2, 'https://bbangho-server.duckdns.org/legal/privacy');
});

it('Android에서는 토스용 공지를 표시하지 않는다', () => {
  mockIsTossMiniApp = false;
  render(<TossTermsNotice />);
  expect(screen.queryByRole('link')).toBeNull();
});

it('홈 화면을 열어 둔 상태에서도 시행 시각에 공지를 닫는다', () => {
  jest.useFakeTimers({ now: Date.parse('2027-01-03T14:59:59Z') });
  try {
    render(<TossTermsNotice />);
    expect(screen.getByRole('link', { name: '이용약관 3판' })).toBeTruthy();
    act(() => jest.advanceTimersByTime(1_000));
    expect(screen.queryByRole('link')).toBeNull();
  } finally {
    jest.useRealTimers();
  }
});

it('한국시간 시행 시각부터 사전 공지를 숨긴다', () => {
  jest.mocked(Date.now).mockReturnValue(Date.parse('2027-01-03T15:00:00Z'));
  render(<TossTermsNotice />);
  expect(screen.queryByRole('link')).toBeNull();
});
