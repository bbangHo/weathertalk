// 알림 설정: 서버에 있는 설정만 저장한다. 한 항목을 바꿀 때 같은 구독의 다른 항목은 그대로 보낸다.
import { fireEvent, screen, waitFor } from '@testing-library/react-native';

import { jsonResponse, problem, type FakeCall } from '@/test-utils/apiClient';
import { installFetch, pathOf } from '@/test-utils/globalFetch';
import { renderWithClient } from '@/test-utils/render';

import { NotificationSettingsScreen } from '../NotificationSettingsScreen';
import { COMMENT_ALERT_PATH, SUBSCRIPTIONS_PATH } from '../notificationSettings';

const subscription = {
  id: 's1',
  targetType: 'FOLLOW_CURRENT',
  neighborhoodId: null,
  neighborhoodName: null,
  resolvedNeighborhoodName: '역삼1동',
  dailyEnabled: true,
  dailyTimes: ['07:30:00'],
  precipitationForecastEnabled: true,
  fieldReportPrecipitationEnabled: false,
};

function serve(settings: Record<string, unknown>, put?: (call: FakeCall) => Response) {
  return installFetch((call) => {
    if (call.method === 'PUT' && put) {
      return put(call);
    }
    if (pathOf(call) === SUBSCRIPTIONS_PATH) {
      return jsonResponse(200, settings);
    }
    return jsonResponse(404, {});
  });
}

const puts = (calls: FakeCall[]) => calls.filter((call) => call.method === 'PUT');

it('예보와 다른 제보를 켜면 정기 날씨·비 소식 설정은 그대로 둔 채 그 항목만 바꿔 보낸다', async () => {
  const { calls } = serve({ linkedToMember: true, commentAlertEnabled: false, subscriptions: [subscription] }, (call) =>
    jsonResponse(200, { ...subscription, ...(call.body as object) }),
  );
  renderWithClient(<NotificationSettingsScreen />);
  expect((await screen.findByTestId('notify-precipitation')).props.accessibilityState.checked).toBe(true);
  expect(screen.getByTestId('notify-field-report').props.accessibilityState.checked).toBe(false);

  fireEvent.press(screen.getByTestId('notify-field-report'));

  await waitFor(() => expect(screen.getByTestId('notify-field-report').props.accessibilityState.checked).toBe(true));
  expect(pathOf(puts(calls)[0])).toBe(SUBSCRIPTIONS_PATH);
  expect(puts(calls)[0].body).toEqual({
    targetType: 'FOLLOW_CURRENT',
    neighborhoodId: null,
    dailyEnabled: true,
    dailyTimes: ['07:30:00'],
    precipitationForecastEnabled: true,
    fieldReportPrecipitationEnabled: true,
  });
});

it('저장이 실패하면 스위치를 그대로 두고 사유를 보여준다', async () => {
  serve({ linkedToMember: true, commentAlertEnabled: true, subscriptions: [] }, () => problem(503, 'TEMPORARILY_UNAVAILABLE'));
  renderWithClient(<NotificationSettingsScreen />);
  fireEvent.press(await screen.findByTestId('notify-comment'));

  expect(await screen.findByTestId('notify-error')).toHaveTextContent('TEMPORARILY_UNAVAILABLE 안내');
  expect(screen.getByTestId('notify-comment').props.accessibilityState.checked).toBe(true);
});

it('댓글 알림 켜기는 회원 연결 기기만 되고, 서버에 없는 좋아요 알림은 꺼진 채 준비 중이다', async () => {
  const { calls } = serve({ linkedToMember: false, commentAlertEnabled: false, subscriptions: [] });
  renderWithClient(<NotificationSettingsScreen />);

  expect((await screen.findByTestId('notify-comment')).props.accessibilityState.disabled).toBe(true);
  expect(screen.getByText('가입하면 켤 수 있어요')).toBeTruthy();
  expect(screen.getByLabelText('내 글에 좋아요 알림').props.accessibilityState).toEqual({ checked: false, disabled: true });
  expect(screen.getByText('준비 중')).toBeTruthy();
  expect(calls.some((call) => pathOf(call) === COMMENT_ALERT_PATH)).toBe(false);
});
