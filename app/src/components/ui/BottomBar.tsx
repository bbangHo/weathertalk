// A′ 화면 아래 고정 버튼 자리: 위로 갈수록 투명해지는 띠가 스크롤되는 내용을 흐리게 덮고, 그 아래 버튼·안내를 둔다.
import { LinearGradient } from 'expo-linear-gradient';
import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { colors, spacing } from '@/theme';

/** 띠 높이: 버튼 위로 내용이 흐려지며 사라지는 길이 */
const FADE = 32;

/** surface: 흰 바탕 화면에서는 띠도 흰색으로 */
export function BottomBar({ children, surface }: { children: ReactNode; surface?: boolean }) {
  const color = surface ? colors.surface : colors.background;
  return (
    <View style={styles.root} pointerEvents="box-none">
      <LinearGradient
        colors={[surface ? colors.surfaceClear : colors.backgroundClear, color]}
        style={styles.fade}
        pointerEvents="none"
      />
      <SafeAreaView edges={['bottom']} style={[styles.bar, { backgroundColor: color }]}>
        {children}
      </SafeAreaView>
    </View>
  );
}

/** 고정 버튼에 가리지 않게 스크롤 내용 아래에 두는 여백 */
export const BOTTOM_BAR_SPACE = 140;

const styles = StyleSheet.create({
  root: { position: 'absolute', left: 0, right: 0, bottom: 0 },
  fade: { height: FADE },
  bar: {
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.lg,
    gap: spacing.sm,
  },
});
