import { renderHook } from '@testing-library/react-native';

import { useCloseOnBack } from '../useCloseOnBack.ait';

const mockUnsubscribe = jest.fn();
const mockAdd = jest.fn((_event: string, _args: { onEvent: () => void }) => mockUnsubscribe);
jest.mock('@apps-in-toss/web-framework', () => ({
  graniteEvent: { addEventListener: (event: string, args: { onEvent: () => void }) => mockAdd(event, args) },
}));

it('열린 동안만 뒤로 가기를 받아 닫는다', async () => {
  const close = jest.fn();
  const view = await renderHook(({ open }: { open: boolean }) => useCloseOnBack(open, close), {
    initialProps: { open: false },
  });
  expect(mockAdd).not.toHaveBeenCalled();

  await view.rerender({ open: true });
  mockAdd.mock.calls[0][1].onEvent();
  expect(close).toHaveBeenCalledTimes(1);

  await view.rerender({ open: false });
  expect(mockUnsubscribe).toHaveBeenCalledTimes(1);
});
