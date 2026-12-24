import { render } from '@testing-library/react-native';
import { router, useIsFocused } from 'expo-router';

import { ApiError, ErrorCodes } from '@/api/errors';

import { HomeScreen } from '../HomeScreen';
import { useHome } from '../useHome';

jest.mock('expo-router', () => ({
  router: { push: jest.fn() },
  useIsFocused: jest.fn(),
  useLocalSearchParams: () => ({}),
}));
jest.mock('../useHome', () => ({ useHome: jest.fn() }));
jest.mock('@/neighborhood/hooks', () => ({ useInterestNeighborhoods: () => ({ data: [] }) }));
jest.mock('@/neighborhood/viewingStore', () => ({
  useViewingState: () => ({ hydrated: true, onboardingCompleted: true, viewingNeighborhoodId: null, current: null }),
  viewingKindOf: () => 'none',
  viewingStore: { setViewing: jest.fn() },
}));
jest.mock('@/session/useSession', () => ({ useSession: () => ({ status: 'member' }) }));

test('동네 검색은 홈이 보일 때만, 한 번 보낸다', async () => {
  const error = new ApiError({ status: 422, code: ErrorCodes.VIEWING_NEIGHBORHOOD_UNRESOLVED, detail: null });
  jest.mocked(useHome).mockReturnValue({
    query: { error, errorUpdatedAt: 1, isSuccess: false, isError: true, isPending: false, refetch: jest.fn() },
    enabled: true,
    home: null,
    cachedSavedAt: null,
  } as unknown as ReturnType<typeof useHome>);
  jest.mocked(useIsFocused).mockReturnValue(false);
  const view = await render(<HomeScreen />);
  expect(router.push).not.toHaveBeenCalled();
  jest.mocked(useIsFocused).mockReturnValue(true);
  await view.rerender(<HomeScreen />);
  await view.rerender(<HomeScreen />);
  expect(router.push).toHaveBeenCalledTimes(1);
});
