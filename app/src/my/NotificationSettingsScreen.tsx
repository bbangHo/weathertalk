// SCR-11 알림 설정(A′ 시안): 날씨(비 소식·예보와 다른 제보)는 현재 동네 구독, 활동(댓글)은 기기 댓글 알림.
// 서버에 없는 설정(내 글에 좋아요)은 저장되는 척하지 않고 꺼진 채 "준비 중"으로 둔다.
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';

import { api } from '@/api';
import { isApiError } from '@/api/errors';
import { AppText, ListGroup, ListRow, Screen, SectionState, Toggle } from '@/components/ui';
import { useNeighborhoodDetail } from '@/neighborhood/hooks';
import { useViewingState } from '@/neighborhood/viewingStore';
import { queryKeys } from '@/query/queryKeys';
import { colors, spacing } from '@/theme';

import {
  followCurrent,
  getNotificationSettings,
  type NotificationSettings,
  putCommentAlert,
  putSubscription,
  withToggle,
} from './notificationSettings';

type Key = 'precipitation' | 'fieldReport' | 'comment';

export function NotificationSettingsScreen() {
  const queryClient = useQueryClient();
  const viewing = useViewingState();
  const current = useNeighborhoodDetail(viewing.current?.neighborhoodId ?? null);
  const settings = useQuery({
    queryKey: queryKeys.notification.subscriptions(),
    queryFn: ({ signal }) => getNotificationSettings(api, signal),
  });
  const [saving, setSaving] = useState<Key | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (settings.isPending) {
    return <ActivityIndicator style={styles.loading} color={colors.primary} />;
  }
  if (settings.isError || !settings.data) {
    return (
      <Screen>
        <SectionState status="failed" failedMessage="알림 설정을 불러오지 못했어요" onRetry={() => settings.refetch()} />
      </Screen>
    );
  }

  const data = settings.data;
  const subscription = followCurrent(data);
  const update = (next: NotificationSettings) => queryClient.setQueryData(queryKeys.notification.subscriptions(), next);

  // 서버가 저장한 값으로만 화면을 바꾼다(실패하면 그대로 두고 사유를 보인다).
  const save = async (key: Key, run: () => Promise<NotificationSettings>) => {
    setError(null);
    setSaving(key);
    try {
      update(await run());
    } catch (cause) {
      setError(isApiError(cause) && cause.detail ? cause.detail : '알림 설정을 바꾸지 못했어요. 다시 시도해 주세요.');
    } finally {
      setSaving(null);
    }
  };

  const toggleSubscription = (key: Key, patch: Parameters<typeof withToggle>[1]) =>
    save(key, async () => {
      const saved = await putSubscription(api, withToggle(subscription, patch));
      const others = data.subscriptions.filter((item) => item.targetType !== 'FOLLOW_CURRENT');
      return { ...data, subscriptions: saved ? [...others, saved] : others };
    });

  const where = current.data?.eupmyeondongName ?? '현재 동네';
  return (
    <Screen>
      <ListGroup title="날씨">
        <ListRow
          title="비 소식"
          subtitle={`${where}에 비가 오기 전에 미리 알려요`}
          right={
            <Toggle
              value={subscription?.precipitationForecastEnabled ?? false}
              disabled={saving !== null}
              onChange={(on) => toggleSubscription('precipitation', { precipitationForecastEnabled: on })}
              accessibilityLabel="비 소식 알림"
              testID="notify-precipitation"
            />
          }
        />
        <ListRow
          title="예보와 다른 제보"
          subtitle="이웃 제보가 예보와 다를 때만"
          right={
            <Toggle
              value={subscription?.fieldReportPrecipitationEnabled ?? false}
              disabled={saving !== null}
              onChange={(on) => toggleSubscription('fieldReport', { fieldReportPrecipitationEnabled: on })}
              accessibilityLabel="예보와 다른 제보 알림"
              testID="notify-field-report"
            />
          }
        />
      </ListGroup>
      <ListGroup title="활동">
        <ListRow
          title="내 글에 댓글"
          subtitle={data.linkedToMember ? undefined : '가입하면 켤 수 있어요'}
          right={
            <Toggle
              value={data.commentAlertEnabled}
              // 켜기는 회원 연결 기기만 된다. 이미 켜져 있으면 끌 수는 있다.
              disabled={saving !== null || (!data.linkedToMember && !data.commentAlertEnabled)}
              onChange={(on) =>
                save('comment', async () => ({ ...data, commentAlertEnabled: (await putCommentAlert(api, on)).enabled }))
              }
              accessibilityLabel="내 글에 댓글 알림"
              testID="notify-comment"
            />
          }
        />
        <ListRow
          title="내 글에 좋아요"
          subtitle="준비 중"
          right={<Toggle value={false} disabled onChange={() => undefined} accessibilityLabel="내 글에 좋아요 알림" />}
        />
      </ListGroup>
      {error ? (
        <AppText tone="danger" accessibilityRole="alert" testID="notify-error">
          {error}
        </AppText>
      ) : null}
      <View style={styles.footer}>
        <AppText variant="caption" tone="secondary">
          광고·이벤트 알림은 보내지 않아요. 휴대폰 설정에서 알림이 꺼져 있으면 여기서 켜도 오지 않아요.
        </AppText>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  loading: { marginTop: spacing.xl },
  footer: { paddingHorizontal: spacing.sm },
});
