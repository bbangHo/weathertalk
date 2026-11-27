// A′ 켜기/끄기 스위치(iOS 모양: 켜면 파랑 판, 흰 동그라미가 오른쪽). 웹·테스트에서도 같은 모양이 나오게 직접 그린다.
import { Pressable, StyleSheet, View } from 'react-native';

import { colors, radii } from '@/theme';

export function Toggle({
  value,
  onChange,
  disabled = false,
  accessibilityLabel,
  testID,
}: {
  value: boolean;
  onChange: (next: boolean) => void;
  disabled?: boolean;
  accessibilityLabel: string;
  testID?: string;
}) {
  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ checked: value, disabled }}
      disabled={disabled}
      hitSlop={8}
      onPress={() => onChange(!value)}
      style={[styles.track, value && styles.trackOn, disabled && styles.off]}
      testID={testID}
    >
      <View style={[styles.knob, value && styles.knobOn]} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  track: {
    width: 52,
    height: 32,
    padding: 2,
    borderRadius: radii.pill,
    backgroundColor: colors.surfaceMuted,
    justifyContent: 'center',
  },
  trackOn: { backgroundColor: colors.primary },
  off: { opacity: 0.45 },
  knob: { width: 28, height: 28, borderRadius: radii.pill, backgroundColor: colors.surface },
  knobOn: { alignSelf: 'flex-end' },
});
