// A′ 하늘 바탕. 화면에 고정하고 내용만 그 위로 스크롤한다.
// 홈·첫 실행은 하늘 그라데이션 전체, 커뮤니티·마이 같은 탭 첫 화면은 위만 옅은 하늘(soft)이다.
import { LinearGradient } from 'expo-linear-gradient';
import { StyleSheet } from 'react-native';

import { colors } from '@/theme';

export function SkyBackground({ soft = false }: { soft?: boolean }) {
  return (
    <LinearGradient
      colors={soft ? [colors.skyMid, colors.background] : [colors.skyTop, colors.skyMid, colors.background]}
      locations={soft ? [0, 0.3] : [0, 0.35, 0.75]}
      style={StyleSheet.absoluteFill}
      pointerEvents="none"
    />
  );
}
