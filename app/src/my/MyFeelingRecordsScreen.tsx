// SCR-14 내 체감 기록 (07 SCR-14, 04 FR-FEL-11): 최근 30일 기록(시각·동네·태그·출처)과 feeling이 낸 내 패턴을 보여주기만 한다.
import { router } from 'expo-router';
import { ActivityIndicator, StyleSheet, View } from 'react-native';

import { AppText, Button, Screen, SectionState } from '@/components/ui';
import { routes } from '@/navigation/routes';
import { useSession } from '@/session/useSession';
import { colors, radii, spacing } from '@/theme';

import { FeelingPatternView, FeelingRecordRow } from './components';
import { useMyFeelingRecords } from './MyPageScreen';
import { MembersOnly } from './MyPostsScreen';

export const MY_RECORDS_EMPTY = '최근 30일 동안 남긴 기록이 없어요';

export function MyFeelingRecordsScreen() {
  const session = useSession();
  const isMember = session.status === 'member';
  const records = useMyFeelingRecords(isMember);

  if (!isMember) {
    return <MembersOnly />;
  }
  if (records.isPending) {
    return <ActivityIndicator style={styles.loading} color={colors.primary} />;
  }
  if (records.isError || !records.data) {
    return (
      <Screen>
        <SectionState status="failed" failedMessage="기록을 불러오지 못했어요" onRetry={() => records.refetch()} />
      </Screen>
    );
  }
  const { records: items, pattern } = records.data;
  return (
    <Screen>
      <FeelingPatternView pattern={pattern} />
      {items.length === 0 ? (
        <SectionState
          status="empty"
          fill
          icon="thermometer-outline"
          emptyMessage={MY_RECORDS_EMPTY}
          emptyAction={
            // 현재 동네를 몰라도 '남기기' 탭처럼 기록 화면으로 보낸다. 동네 확인은 그 화면이 한다.
            <Button title="체감 기록 남기기" onPress={() => router.push(routes.feelingRecord())} testID="records-write" />
          }
        />
      ) : (
        // 각 줄 아래 구분선 중 마지막 것은 판 밖으로 밀어 가린다
        <View style={styles.group}>
          <View style={styles.groupInner}>
            {items.map((record) => (
              <FeelingRecordRow key={record.id.value} record={record} />
            ))}
          </View>
        </View>
      )}
      <AppText variant="caption" tone="secondary">
        기록은 고치거나 지울 수 없어요
      </AppText>
    </Screen>
  );
}

const styles = StyleSheet.create({
  loading: { marginTop: spacing.xl },
  group: { backgroundColor: colors.surface, borderRadius: radii.lg, paddingHorizontal: spacing.lg, overflow: 'hidden' },
  groupInner: { marginBottom: -1 },
});
