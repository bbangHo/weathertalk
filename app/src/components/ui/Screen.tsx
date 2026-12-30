import type { ReactNode } from 'react';
import { ScrollView, StyleSheet } from 'react-native';
import { SafeAreaView, type Edge } from 'react-native-safe-area-context';

import { useTabBarSpace } from '@/components/navigation/tabBar';
import { useWideLayout } from '@/platform/wideLayout';
import { colors, spacing } from '@/theme';

import { SkyBackground } from './SkyBackground';

export type ScreenProps = {
  children: ReactNode;
  /** 헤더가 있는 화면은 위쪽 안전 영역을 헤더가 처리하므로 기본은 아래·좌우만 */
  edges?: Edge[];
  scroll?: boolean;
  /** A′ 탭 첫 화면: 위만 옅은 하늘 바탕(위쪽 안전 영역도 직접 맡는다) */
  sky?: boolean;
};

export function Screen({ children, edges = ['left', 'right', 'bottom'], scroll = true, sky = false }: ScreenProps) {
  const wide = useWideLayout();
  const tabSpace = useTabBarSpace();
  return (
    <SafeAreaView style={styles.root} edges={sky ? ['top', ...edges] : edges}>
      {sky ? <SkyBackground soft /> : null}
      {scroll ? (
        <ScrollView
          // 하늘 바탕(sky)은 탭 첫 화면이라 떠 있는 탭바만큼 아래를 비운다
          contentContainerStyle={[styles.content, wide && styles.contentWide, sky && { paddingBottom: spacing.lg + tabSpace }]}
        >{children}</ScrollView>
      ) : (
        children
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  content: { flexGrow: 1, padding: spacing.lg, gap: spacing.md },
  // 넓은 화면(PC 웹)에서 폼·목록이 끝까지 늘어나지 않게 가운데 열로
  contentWide: { width: '100%', maxWidth: 720, alignSelf: 'center' },
});
