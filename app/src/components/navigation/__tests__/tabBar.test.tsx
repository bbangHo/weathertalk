// 떠 있는 탭바가 가리는 높이: 화면들이 이만큼 아래를 비운다
import { renderHook } from '@testing-library/react-native';
import type { ReactNode } from 'react';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';

import { useTabBarSpace } from '../tabBar';

it('탭바 높이 64 + 아래 여백 12 + 기기 아래 안전 영역', () => {
  const wrapper = ({ children }: { children: ReactNode }) => (
    <SafeAreaInsetsContext.Provider value={{ top: 0, left: 0, right: 0, bottom: 24 }}>
      {children}
    </SafeAreaInsetsContext.Provider>
  );
  expect(renderHook(() => useTabBarSpace(), { wrapper }).result.current).toBe(100);
});
