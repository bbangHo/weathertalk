import { useContext, useEffect, useState } from 'react';
import { Keyboard, Platform } from 'react-native';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';

import { useTabBarSpace } from '@/components/navigation/tabBar';

/**
 * 안드로이드: 키보드가 화면 아래를 가리는 높이. edge-to-edge에서 RN이 키보드 위치(screenY)를 화면 맨 아래로 알려
 * KeyboardAvoidingView가 0만큼 올리므로 높이로 계산한다. 높이에는 하단 시스템 바가 빠져 있다.
 * 탭 안 화면(`underTabBar`)은 탭바 자리가 이미 비어 있어 그만큼 뺀다.
 */
export function useKeyboardOverlap({ underTabBar = true } = {}): number {
  const [height, setHeight] = useState(0);
  const bottom = useContext(SafeAreaInsetsContext)?.bottom ?? 0;
  const tabSpace = useTabBarSpace();
  useEffect(() => {
    if (Platform.OS !== 'android') {
      return;
    }
    const show = Keyboard.addListener('keyboardDidShow', (event) => setHeight(event.endCoordinates.height));
    const hide = Keyboard.addListener('keyboardDidHide', () => setHeight(0));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);
  return height > 0 ? Math.max(0, height + bottom - (underTabBar ? tabSpace : 0)) : 0;
}
