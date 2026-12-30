// 섹션 상태 표시: 정상 / 데이터 없음 / 실패+다시 시도 (07 §1.4-2, §5 오류 표시 정책)
import Ionicons from '@expo/vector-icons/Ionicons';
import type { ComponentProps, ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { colors, radii, spacing } from '@/theme';

import { AppText } from './AppText';
import { Button } from './Button';

export type SectionStatus = 'ok' | 'empty' | 'failed';

export type SectionStateProps = {
  status: SectionStatus;
  children?: ReactNode;
  /** 데이터 없음 문구 (예: "아직 이 동네 글이 없어요") */
  emptyMessage?: string;
  /** 데이터 없음 상태에 붙일 행동(예: 글쓰기 버튼) */
  emptyAction?: ReactNode;
  /** 빈 상태 위 아이콘 원 */
  icon?: ComponentProps<typeof Ionicons>['name'];
  /** 빈 상태 제목 아래 설명 */
  description?: string;
  /** 카드·판 안에 둘 때: 흰 상자를 겹쳐 그리지 않는다 */
  plain?: boolean;
  /** 화면 전체가 빌 때: 남는 자리의 가운데에 둔다 */
  fill?: boolean;
  failedMessage?: string;
  onRetry?: () => void | Promise<unknown>;
};

export function SectionState({
  status,
  children,
  emptyMessage = '아직 보여줄 내용이 없어요',
  emptyAction,
  icon,
  description,
  plain = false,
  fill = false,
  failedMessage = '불러오지 못했어요',
  onRetry,
}: SectionStateProps) {
  if (status === 'ok') {
    return <>{children}</>;
  }
  if (status === 'empty') {
    return (
      <View style={[styles.box, styles.empty, plain && styles.plain, fill && styles.fill]} accessibilityRole="summary">
        {icon ? (
          <View style={styles.iconCircle}>
            <Ionicons name={icon} size={24} color={colors.primary} />
          </View>
        ) : null}
        <AppText variant={icon ? 'button' : 'body'} tone={icon ? 'primary' : 'secondary'} style={styles.center}>
          {emptyMessage}
        </AppText>
        {description ? (
          <AppText variant="caption" tone="secondary" style={styles.center}>
            {description}
          </AppText>
        ) : null}
        {emptyAction ? <View style={styles.action}>{emptyAction}</View> : null}
      </View>
    );
  }
  return (
    <View style={styles.box} accessibilityRole="alert">
      <AppText tone="danger">{failedMessage}</AppText>
      {onRetry ? <Button title="다시 시도" variant="secondary" onPress={onRetry} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    backgroundColor: colors.surface,
    borderRadius: radii.lg,
    padding: spacing.lg,
    gap: spacing.md,
    alignItems: 'flex-start',
  },
  empty: { alignItems: 'center', paddingVertical: spacing.xl },
  plain: { backgroundColor: 'transparent', paddingHorizontal: 0, paddingVertical: spacing.sm },
  fill: { flex: 1, justifyContent: 'center', backgroundColor: 'transparent' },
  center: { textAlign: 'center' },
  iconCircle: {
    width: 56,
    height: 56,
    borderRadius: radii.pill,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.primarySoft,
  },
  action: { alignSelf: 'stretch', gap: spacing.sm },
});
