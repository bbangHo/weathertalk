// SCR-02 현재 동네 줄 '다시 찾기': 기기 안에서 판정하고, 확인한 뒤에만 현재·보는 동네를 바꾸며 회원은 동네 ID로 서버도 맞춘다(ADR 0009)
import AsyncStorage from '@react-native-async-storage/async-storage';
import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import * as Location from 'expo-location';
import * as SecureStore from 'expo-secure-store';

import { sessionStore } from '@/session/sessionStore';
import { generalStore } from '@/storage';
import { jsonResponse, tokens } from '@/test-utils/apiClient';
import { installFetch, pathOf } from '@/test-utils/globalFetch';
import { neighborhoodResponse } from '@/test-utils/homeFixtures';
import { renderWithClient } from '@/test-utils/render';

import { NeighborhoodSwitchScreen } from '../NeighborhoodSwitchScreen';
import { viewingStore } from '../viewingStore';

const mockedLocation = Location as jest.Mocked<typeof Location>;
const CURRENT_PATH = '/api/v1/members/me/current-neighborhood';
/** jest.setup의 기본 모의 좌표(37.5, 127.0)가 속한 동네 */
const BANPO2 = '1165057000';

beforeEach(async () => {
  await AsyncStorage.clear();
  (SecureStore as unknown as { __store: Map<string, string> }).__store.clear();
  sessionStore.becomeGuest();
  viewingStore.reset();
  await viewingStore.hydrate();
  mockedLocation.getForegroundPermissionsAsync.mockResolvedValue({
    status: 'granted',
    granted: true,
    canAskAgain: true,
    expires: 'never',
  } as never);
});

function serve() {
  return installFetch((call) => {
    const path = pathOf(call);
    if (path === CURRENT_PATH) {
      return jsonResponse(200, { neighborhood: neighborhoodResponse(BANPO2, '반포2동'), confirmedAt: null });
    }
    if (path === '/api/v1/members/me/interest-neighborhoods') {
      return jsonResponse(200, []);
    }
    return jsonResponse(200, neighborhoodResponse(BANPO2, '반포2동'));
  });
}

/** 확인 창에서 index번째 버튼(0: 아니요, 1: 확인)을 누른다 */
it('"지금 위치 날씨 보기"는 보기만 바꾼다: 내 동네·저장값·서버 현재 동네는 그대로', async () => {
  await sessionStore.saveTokens(tokens('m'));
  mockedLocation.requestForegroundPermissionsAsync.mockResolvedValue({ status: 'granted', granted: true, canAskAgain: true, expires: 'never' } as never);
  const { calls } = serve();
  renderWithClient(<NeighborhoodSwitchScreen />);

  fireEvent.press(await screen.findByTestId('switch-locate'));

  await waitFor(() => expect(viewingStore.getState()).toMatchObject({ viewingNeighborhoodId: BANPO2, gpsViewing: true }));
  expect(viewingStore.getState().current).toBeNull();
  await expect(generalStore.get('lastViewedNeighborhood')).resolves.toBeNull();
  expect(calls.filter((call) => pathOf(call) === CURRENT_PATH)).toHaveLength(0);
});
