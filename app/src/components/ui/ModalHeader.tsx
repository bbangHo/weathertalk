// A′ 아래에서 올라오는 작성 화면(글쓰기·체감 기록·현장 제보)의 머리: 왼쪽 "닫기", 가운데 제목, 오른쪽 동작(선택).
// 화면이 직접 그려서, 머리 오른쪽 버튼(예: 올리기)도 화면 상태와 테스트에서 함께 다룬다.
import { router } from 'expo-router';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { colors, sizes, spacing } from '@/theme';

import { AppText } from './AppText';

/** 작성 화면 닫기. 앞 화면이 없으면(주소로 바로 연 경우) 홈으로 */
export function closeModal() {
  if (router.canGoBack()) {
    router.back();
  } else {
    router.replace('/');
  }
}

export function ModalHeader({
  title,
  right,
  onClose = closeModal,
}: {
  title: string;
  right?: ReactNode;
  onClose?: () => void;
}) {
  return (
    <SafeAreaView edges={['top']} style={styles.root}>
      <View style={styles.row}>
        <Pressable accessibilityRole="button" hitSlop={8} onPress={onClose} style={styles.side} testID="modal-close">
          <AppText>닫기</AppText>
        </Pressable>
        <AppText variant="heading" accessibilityRole="header" numberOfLines={1} style={styles.title}>
          {title}
        </AppText>
        <View style={[styles.side, styles.right]}>{right}</View>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { backgroundColor: colors.background },
  row: { flexDirection: 'row', alignItems: 'center', minHeight: 52, paddingHorizontal: spacing.lg },
  side: { width: 72, minHeight: sizes.touch, justifyContent: 'center' },
  right: { alignItems: 'flex-end' },
  title: { flex: 1, textAlign: 'center' },
});
