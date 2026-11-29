// 알림 설정 API (06 FR-NOTI-06·07, backend notification/internal/web/SubscriptionController·DeviceController)
// 기기 단위 설정이라 기기 헤더(X-Device-Id·Key)를 붙인다.
import type { ApiClient } from '@/api/client';

export const SUBSCRIPTIONS_PATH = '/api/v1/notification/subscriptions';
export const COMMENT_ALERT_PATH = '/api/v1/notification/devices/me/comment-alert';

/** FOLLOW_CURRENT: 현재 동네 따라가기, FIXED: 지정 동네 */
export type TargetType = 'FOLLOW_CURRENT' | 'FIXED';

export type Subscription = {
  id: string;
  targetType: TargetType;
  neighborhoodId: string | null;
  neighborhoodName: string | null;
  resolvedNeighborhoodName: string | null;
  dailyEnabled: boolean;
  dailyTimes: string[];
  precipitationForecastEnabled: boolean;
  fieldReportPrecipitationEnabled: boolean;
};

export type NotificationSettings = {
  linkedToMember: boolean;
  commentAlertEnabled: boolean;
  subscriptions: Subscription[];
};

export type SubscriptionInput = {
  targetType: TargetType;
  neighborhoodId: string | null;
  dailyEnabled: boolean;
  dailyTimes: string[];
  precipitationForecastEnabled: boolean;
  fieldReportPrecipitationEnabled: boolean;
};

export function getNotificationSettings(api: ApiClient, signal?: AbortSignal): Promise<NotificationSettings> {
  return api.get<NotificationSettings>(SUBSCRIPTIONS_PATH, { device: true, signal });
}

/** 구독 생성·변경. 모두 꺼지면 서버가 지우고 204(undefined)를 준다. */
export function putSubscription(api: ApiClient, input: SubscriptionInput): Promise<Subscription | undefined> {
  return api.put<Subscription | undefined>(SUBSCRIPTIONS_PATH, input, { device: true });
}

/** 댓글 알림 켜기·끄기. 켜기는 회원 연결 기기만 된다. */
export function putCommentAlert(api: ApiClient, enabled: boolean): Promise<{ enabled: boolean }> {
  return api.put<{ enabled: boolean }>(COMMENT_ALERT_PATH, { enabled }, { device: true });
}

/** 현재 동네를 따라가는 구독(알림 설정 화면이 다루는 것). 없으면 모두 꺼진 상태 */
export function followCurrent(settings: NotificationSettings): Subscription | null {
  return settings.subscriptions.find((item) => item.targetType === 'FOLLOW_CURRENT') ?? null;
}

/** 현재 동네 구독에서 한 항목만 바꾼 요청. 다른 항목(정기 날씨 알림 등)은 그대로 둔다. */
export function withToggle(
  current: Subscription | null,
  patch: Partial<Pick<SubscriptionInput, 'precipitationForecastEnabled' | 'fieldReportPrecipitationEnabled'>>,
): SubscriptionInput {
  return {
    targetType: 'FOLLOW_CURRENT',
    neighborhoodId: null,
    dailyEnabled: current?.dailyEnabled ?? false,
    dailyTimes: current?.dailyTimes ?? [],
    precipitationForecastEnabled: current?.precipitationForecastEnabled ?? false,
    fieldReportPrecipitationEnabled: current?.fieldReportPrecipitationEnabled ?? false,
    ...patch,
  };
}
