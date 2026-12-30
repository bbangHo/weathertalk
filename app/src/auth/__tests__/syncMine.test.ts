import type { ApiClient } from '@/api/client';
import { viewingStore } from '@/neighborhood/viewingStore';

import { defaultPostLoginDeps } from '../completeLogin';

test('기기에 내 동네가 없으면 계정의 내 동네를 가져온다', async () => {
  viewingStore.reset();
  const client = {
    get: jest.fn().mockResolvedValue({ neighborhood: { id: '1168064000' }, confirmedAt: '2026-12-24T00:00:00Z' }),
    put: jest.fn(),
  } as unknown as ApiClient;
  await defaultPostLoginDeps(client).syncMine();
  expect(viewingStore.getState().current?.neighborhoodId).toBe('1168064000');
  expect(client.put).not.toHaveBeenCalled();
});
