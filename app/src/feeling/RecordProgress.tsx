// 개인화까지 남은 기록 수(넛지: 진행 피드백). 세는 기준은 서버의 내 체감 패턴(FR-FEL-11·14) 그대로다.
import { useQuery } from '@tanstack/react-query';
import { StyleSheet, View } from 'react-native';

import { api } from '@/api';
import { AppText } from '@/components/ui';
import { getMyFeelingRecords } from '@/my/api';
import { queryKeys } from '@/query/queryKeys';
import { colors, radii, spacing } from '@/theme';

// shortcut: 서버 설정(feeling.my-pattern.min-records, my-records.period 30d)이 응답에 없어 복사해 둔다. 설정을 바꾸면 응답에 싣는다.
export const RECORDS_NEEDED = 5;

/** 지금까지 센 기록 수. 비회원·조회 실패·이미 채움이면 null(아무것도 그리지 않는다) */
export function useRecordProgress(enabled: boolean): number | null {
  const query = useQuery({
    queryKey: queryKeys.me.feelingRecords(),
    queryFn: () => getMyFeelingRecords(api),
    enabled,
  });
  const count = query.data?.pattern?.tendencySampleCount;
  return enabled && typeof count === 'number' && count < RECORDS_NEEDED ? count : null;
}

export function RecordProgressCard({ count }: { count: number }) {
  const title = `최근 30일 ${RECORDS_NEEDED}번 중 ${count}번 남겼어요`;
  const next = `${RECORDS_NEEDED - count}번 더 남기면 내 체감과 비교해요`;
  return (
    <View accessible accessibilityLabel={`${title}. ${next}`} style={styles.card} testID="record-progress">
      <AppText variant="bodyStrong">{title}</AppText>
      <AppText variant="bodyStrong">{next}</AppText>
      <View style={styles.bar}>
        {Array.from({ length: RECORDS_NEEDED }, (_, index) => (
          <View key={index} style={[styles.step, index < count && styles.stepDone]} />
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: colors.primarySoft, borderRadius: radii.button, padding: spacing.lg, gap: spacing.xs },
  bar: { flexDirection: 'row', gap: spacing.sm, marginVertical: spacing.xs },
  step: { flex: 1, height: spacing.sm, borderRadius: radii.pill, backgroundColor: colors.surface },
  stepDone: { backgroundColor: colors.primary },
});
