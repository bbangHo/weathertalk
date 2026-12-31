// 하단 탭 공통 크기. 가운데 남기기 버튼도 같은 값을 써서 다른 탭과 줄을 맞춘다.
import { useContext } from 'react';
import type { TextStyle, ViewStyle } from 'react-native';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';

import { useWideLayout } from '@/platform/wideLayout';

import { colors, radii, shadows, sizes, spacing, typography } from '@/theme';

export const TAB_ICON_SIZE = 24;

const TAB_BAR_HEIGHT = sizes.tabBar;
/** 탭바 아래 여백(안전 영역 위) */
export const TAB_BAR_GAP = 12;

/** 화면 아래에서 탭바가 가리는 높이. 넓은 화면(사이드바)은 0 */
export function useTabBarSpace(): number {
  const bottom = useContext(SafeAreaInsetsContext)?.bottom ?? 0;
  return useWideLayout() ? 0 : bottom + TAB_BAR_GAP + TAB_BAR_HEIGHT;
}

export const tabLabelStyle: TextStyle = typography.tabLabel;

/** 탭 높이가 64로 고정이라 글꼴 확대는 여기까지만 따른다(2.0에서는 "커뮤니티"가 잘렸다). */
export const TAB_LABEL_MAX_SCALE = 1.3;

/** A′ 떠 있는 둥근 탭바: 반투명 흰 판, 빛 받는 테두리, 옅은 그림자(시안: 옆 20 · 높이 64 · 그림자 0/8/24) */
export const floatingTabBarStyle: ViewStyle = {
  // 화면 위에 띄워 내용이 뒤로 지나가게 한다. 화면은 useTabBarSpace만큼 아래를 비운다
  position: 'absolute',
  marginHorizontal: spacing.card,
  height: TAB_BAR_HEIGHT,
  paddingTop: spacing.xs,
  paddingBottom: spacing.xs,
  paddingHorizontal: spacing.sm,
  borderRadius: radii.pill,
  borderTopWidth: 1,
  borderWidth: 1,
  borderColor: colors.glassEdge,
  backgroundColor: colors.tabBar,
  ...shadows.tabBar,
};

/** 탭 한 칸: 고른 탭은 연한 파랑 알약 바탕(tabBarActiveBackgroundColor)이 보이게 둥글게 */
export const tabItemStyle: ViewStyle = { borderRadius: radii.pill, marginHorizontal: spacing.xs, overflow: 'hidden' };
