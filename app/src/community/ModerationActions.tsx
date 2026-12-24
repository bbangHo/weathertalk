// 남의 글·댓글의 신고·차단(Google Play 사용자 생성 콘텐츠 요건). 비회원이 누르면 서버의 SIGNUP_REQUIRED로 가입 시트가 열린다.
import { useState } from 'react';
import { Modal, Pressable, StyleSheet, View } from 'react-native';

import { api } from '@/api';
import { ErrorCodes, isApiError } from '@/api/errors';
import { AppText, Button } from '@/components/ui';
import { Alert } from '@/platform/alert';
import { colors, radii, spacing } from '@/theme';

import { blockAuthor, type ModerationTarget, reportContent, type ReportReason } from './api';

export const REPORT_REASONS: readonly [ReportReason, string][] = [
  ['ABUSE', '욕설·비방·혐오'],
  ['ILLEGAL', '음란·불법 정보'],
  ['SPAM', '광고·도배'],
  ['PRIVACY', '개인정보 노출'],
  ['USER', '이 이웃의 행동이 문제예요'],
  ['OTHER', '기타'],
];

export const REPORT_DONE = '신고했어요. 운영자가 확인할게요.';

export function ModerationActions({
  target,
  id,
  onBlocked,
}: {
  target: ModerationTarget;
  id: string;
  onBlocked: () => void;
}) {
  const [open, setOpen] = useState(false);

  const run = async (action: () => Promise<unknown>, done: () => void) => {
    try {
      await action();
      done();
    } catch (error) {
      if (isApiError(error, ErrorCodes.SIGNUP_REQUIRED)) {
        return;
      }
      Alert.alert((isApiError(error) && error.detail) || '처리하지 못했어요. 다시 시도해 주세요.', undefined, [{ text: '확인' }]);
    }
  };

  const confirmBlock = () =>
    Alert.alert('이 이웃을 차단할까요?', '이 이웃의 글과 댓글이 내게 보이지 않아요. 마이에서 해제할 수 있어요.', [
      { text: '취소', style: 'cancel' },
      { text: '차단', style: 'destructive', onPress: () => run(() => blockAuthor(api, target, id), onBlocked) },
    ]);

  return (
    <View style={styles.row}>
      <Pressable accessibilityRole="button" hitSlop={8} onPress={() => setOpen(true)} testID={`report-${id}`}>
        <AppText variant="caption" tone="secondary">
          신고
        </AppText>
      </Pressable>
      <Pressable accessibilityRole="button" hitSlop={8} onPress={confirmBlock} testID={`block-${id}`}>
        <AppText variant="caption" tone="secondary">
          차단
        </AppText>
      </Pressable>
      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <View style={styles.backdrop}>
          <View style={styles.sheet}>
            <AppText variant="heading">왜 신고하나요?</AppText>
            {REPORT_REASONS.map(([reason, label]) => (
              <Button
                key={reason}
                title={label}
                variant="secondary"
                testID={`reason-${reason}`}
                onPress={() => {
                  setOpen(false);
                  run(
                    () => reportContent(api, target, id, reason),
                    () => Alert.alert(REPORT_DONE, undefined, [{ text: '확인' }]),
                  );
                }}
              />
            ))}
            <Button title="취소" variant="secondary" onPress={() => setOpen(false)} />
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: spacing.md },
  backdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: colors.viewerBackdrop },
  sheet: {
    backgroundColor: colors.surface,
    borderTopLeftRadius: radii.lg,
    borderTopRightRadius: radii.lg,
    padding: spacing.card,
    gap: spacing.sm,
  },
});
