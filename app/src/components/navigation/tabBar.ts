// 하단 탭 공통 크기. 가운데 남기기 버튼도 같은 값을 써서 다른 탭과 줄을 맞춘다.
import type { TextStyle, ViewStyle } from 'react-native';

import { colors, shadows } from '@/theme';

export const TAB_ICON_SIZE = 24;

// 최소 글자 크기 12
export const tabLabelStyle: TextStyle = { fontSize: 12, lineHeight: 16, fontWeight: '600' };

/** A′ 떠 있는 둥근 탭바: 반투명 흰 판, 빛 받는 테두리, 옅은 그림자(시안: 옆 20 · 높이 64 · 그림자 0/8/24) */
export const floatingTabBarStyle: ViewStyle = {
  position: 'relative',
  marginHorizontal: 20,
  height: 64,
  paddingTop: 4,
  paddingBottom: 4,
  paddingHorizontal: 8,
  borderRadius: 999,
  borderTopWidth: 1,
  borderWidth: 1,
  borderColor: colors.glassEdge,
  backgroundColor: colors.tabBar,
  ...shadows.tabBar,
};

/** 탭 한 칸: 고른 탭은 연한 파랑 알약 바탕(tabBarActiveBackgroundColor)이 보이게 둥글게 */
export const tabItemStyle: ViewStyle = { borderRadius: 999, marginHorizontal: 4, overflow: 'hidden' };
