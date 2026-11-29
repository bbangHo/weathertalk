// SCR-05 현장 제보 (07 SCR-05, §3.1, 03 FR-WEA-04·05·14, BR-WEA-15·16·16a)
// - 보는 동네와 무관하게 현재 동네에 제보한다(SCR-04와 같은 규칙: 판정이 오래됐으면 재판정, 판정 불가면 막음).
// - 축마다 따로 제보한다. 본인 유효 제보는 선택 상태로 보이고, 서버가 준 취소 기한 안에서만 "제보 취소"를 보여준다.
// - 비회원은 제보 때 가입 유도(선택 보존, 자동 제출 없음). 실패는 선택을 유지하고 같은 요청 식별자로 다시 시도한다.
import Ionicons from '@expo/vector-icons/Ionicons';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { type ComponentProps, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { api } from '@/api';
import { isApiError } from '@/api/errors';
import { createIdempotencyKeyHolder } from '@/api/idempotency';
import {
  AppText,
  BOTTOM_BAR_SPACE,
  BottomBar,
  Button,
  ModalHeader,
  SectionState,
  withTopic,
} from '@/components/ui';
import { kstTimeText } from '@/home/format';
import { WriteLocationOff } from '@/location/LocationPreprompt';
import { prepareWriteLocation } from '@/location/writeLocation';
import { useNeighborhoodDetail } from '@/neighborhood/hooks';
import { useViewingState, viewingStore } from '@/neighborhood/viewingStore';
import { type PendingAction, useRestoredAction } from '@/pending/pendingAction';
import { writeGate } from '@/pending/writeGate';
import { queryKeys } from '@/query/queryKeys';
import { useSession } from '@/session/useSession';
import { colors, radii, spacing } from '@/theme';

import { cancelFieldReport, getFieldReportStatus, submitFieldReport } from './api';
import {
  AXES,
  AXIS_KINDS,
  AXIS_LABEL,
  CANCEL_WINDOW_PASSED_MESSAGE,
  isCancelable,
  KIND_LABEL,
  nextCancelDeadline,
  REPORT_LOCATION_UNAVAILABLE,
} from './labels';
import type {
  AxisStatus,
  FieldReport,
  FieldReportAxis,
  FieldReportKind,
  FieldReportResult,
  FieldReportStatus,
} from './types';

export const FIELD_REPORT_ROUTE = '/field-report';
const CANCEL_WINDOW_PASSED = 'FIELD_REPORT_CANCEL_WINDOW_PASSED';

type Picked = Partial<Record<FieldReportAxis, FieldReportKind>>;
type PerAxis = Partial<Record<FieldReportAxis, string>>;

/** 회원/비회원 응답(내 제보 포함 여부)이 섞이지 않게 범위를 키에 넣는다. 무효화는 동네 키로 함께 된다. */
export function fieldReportStatusKey(neighborhoodId: string, isMember: boolean) {
  return [...queryKeys.weather.fieldReports(neighborhoodId), isMember ? 'member' : 'guest'] as const;
}

/** 보류 행동에서 꺼낸 값은 기기 저장분이라 아는 축·종류만 받는다. */
function toPicked(selections: Record<string, string>): Picked {
  const picked: Picked = {};
  for (const axis of AXES) {
    const kind = selections[axis] as FieldReportKind | undefined;
    if (kind && AXIS_KINDS[axis].includes(kind)) {
      picked[axis] = kind;
    }
  }
  return picked;
}

export function FieldReportScreen() {
  const queryClient = useQueryClient();
  const viewing = useViewingState();
  const session = useSession();
  const isMember = session.status === 'member';
  const currentId = viewing.current?.neighborhoodId ?? null;
  const currentName = useNeighborhoodDetail(currentId);

  const status = useQuery({
    queryKey: fieldReportStatusKey(currentId ?? '', isMember),
    queryFn: () => getFieldReportStatus(api, currentId!),
    enabled: currentId !== null && session.status !== 'restoring',
  });

  const [picked, setPicked] = useState<Picked>({});
  const [errors, setErrors] = useState<PerAxis>({});
  const [done, setDone] = useState<PerAxis>({});
  const [notice, setNotice] = useState<string | null>(null);
  const [locationOff, setLocationOff] = useState<{ canAskAgain: boolean } | null>(null);
  // 취소 기한 지남으로 거절된 제보는 서버 기한과 무관하게 버튼을 숨긴다.
  const [expired, setExpired] = useState<ReadonlySet<string>>(new Set());
  const [now, setNow] = useState(() => Date.now());
  // 축마다 한 행동에 요청 식별자 하나: 같은 종류의 다시 시도는 같은 식별자, 종류가 바뀌거나 성공하면 새 식별자.
  const keys = useRef<
    Partial<Record<FieldReportAxis, { kind: FieldReportKind; holder: ReturnType<typeof createIdempotencyKeyHolder> }>>
  >({});

  const myReports = status.data?.myReports ?? [];

  // 가장 이른 취소 기한에 화면을 다시 그려 버튼을 숨긴다.
  const deadline = nextCancelDeadline(myReports, now);
  useEffect(() => {
    if (deadline === null) {
      return;
    }
    const timer = setTimeout(() => setNow(Date.now()), Math.max(0, deadline - Date.now()) + 1);
    return () => clearTimeout(timer);
  }, [deadline]);

  useRestoredAction('fieldReport', ({ action, notice: restoredNotice }) => {
    setPicked(toPicked(action.payload.selections));
    setErrors({});
    setDone({});
    setNotice(restoredNotice ?? '고른 내용을 확인하고 제보해 주세요.');
  });

  const setAxis = (setter: typeof setErrors, axis: FieldReportAxis, value: string | null) =>
    setter((prev) => ({ ...prev, [axis]: value ?? undefined }));

  const pick = (axis: FieldReportAxis, kind: FieldReportKind) => {
    setPicked((prev) => ({ ...prev, [axis]: kind }));
    setAxis(setErrors, axis, null);
    setAxis(setDone, axis, null);
  };

  async function applyResult(result: FieldReportResult): Promise<void> {
    queryClient.setQueryData<FieldReportStatus>(
      fieldReportStatusKey(result.status.neighborhoodId.value, true),
      result.status,
    );
    await queryClient.invalidateQueries({ queryKey: queryKeys.home.all });
  }

  /** 한 축을 보낸다. 가입 유도·위치 확인 취소로 멈춰야 하면 false */
  async function submit(axis: FieldReportAxis): Promise<boolean> {
    const kind = picked[axis];
    if (!kind) {
      return true;
    }
    // 체감 기록처럼 보는 동네와 무관하게 현재 동네에 남기므로 동네 ID는 비워 둔다(복원 때 판정만 되면 통과).
    const action: PendingAction = {
      kind: 'fieldReport',
      route: FIELD_REPORT_ROUTE,
      neighborhoodId: null,
      payload: { selections: { ...picked } },
    };
    if (!(await writeGate.requireMember(action))) {
      return false;
    }
    if (keys.current[axis]?.kind !== kind) {
      keys.current[axis] = { kind, holder: createIdempotencyKeyHolder() };
    }
    const key = keys.current[axis]!.holder.current();
    setAxis(setErrors, axis, null);
    setAxis(setDone, axis, null);
    setNotice(null);
    setLocationOff(null);
    const where = await prepareWriteLocation({ store: viewingStore });
    if (where.status === 'cancelled') {
      return false;
    }
    if (where.status !== 'ok') {
      setLocationOff(where.status === 'location-off' ? { canAskAgain: where.canAskAgain } : null);
      setAxis(setErrors, axis, REPORT_LOCATION_UNAVAILABLE);
      return false;
    }
    try {
      const result = await submitFieldReport(api, kind, where.neighborhoodId, key);
      delete keys.current[axis];
      setPicked((prev) => ({ ...prev, [axis]: undefined }));
      setAxis(setDone, axis, '제보했어요');
      await applyResult(result);
    } catch (cause) {
      if (await writeGate.handleWriteError(cause, action)) {
        return false;
      }
      // 하루 한도·현재 동네 불일치 등 weather·neighborhood가 준 사유를 그대로 보여준다.
      setAxis(
        setErrors,
        axis,
        isApiError(cause) && cause.detail ? cause.detail : '제보하지 못했어요. 다시 시도해 주세요.',
      );
    }
    return true;
  }

  async function cancel(report: FieldReport): Promise<void> {
    setAxis(setErrors, report.axis, null);
    setAxis(setDone, report.axis, null);
    try {
      const result = await cancelFieldReport(api, report.reportId);
      setAxis(setDone, report.axis, '제보를 취소했어요');
      await applyResult(result);
    } catch (cause) {
      if (isApiError(cause) && cause.code === CANCEL_WINDOW_PASSED) {
        setExpired((prev) => new Set(prev).add(report.reportId));
        setAxis(setErrors, report.axis, CANCEL_WINDOW_PASSED_MESSAGE);
        return;
      }
      setAxis(
        setErrors,
        report.axis,
        isApiError(cause) && cause.detail ? cause.detail : '취소하지 못했어요. 다시 시도해 주세요.',
      );
    }
  }

  const pickedAxes = AXES.filter((axis) => picked[axis] !== undefined);
  const pickedText = pickedAxes.map((axis) => KIND_LABEL[picked[axis]!]).join('·');
  const retry = pickedAxes.some((axis) => errors[axis]);
  const submitAll = async () => {
    for (const axis of pickedAxes) {
      if (!(await submit(axis))) {
        return;
      }
    }
  };
  const name = currentName.data?.eupmyeondongName;

  // A′: 큰 질문 제목, 축마다 2열 큰 타일, 아래 고정 버튼 하나(고른 축을 축마다 따로 보낸다)
  return (
    <View style={styles.root}>
      <ModalHeader title="현장 제보" />
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.block}>
          <AppText variant="display">{`지금 ${name ? withTopic(name) : '우리 동네는'}\n어떤가요?`}</AppText>
          <View style={styles.where}>
            <Ionicons name="location" size={16} color={colors.primaryText} />
            <AppText variant="caption" style={styles.whereText} testID="report-neighborhood">
              {currentId ? '제보는 현재 동네에 남고 1시간 뒤 사라져요' : '제보할 때 현재 동네를 확인해요'}
            </AppText>
          </View>
          {notice ? (
            <AppText tone="primary" testID="report-notice">
              {notice}
            </AppText>
          ) : null}
        </View>

        {status.isPending && currentId ? <ActivityIndicator color={colors.primary} /> : null}
        {status.isError ? (
          <SectionState
            status="failed"
            failedMessage="제보 현황을 불러오지 못했어요"
            onRetry={() => status.refetch()}
          />
        ) : null}

        {AXES.map((axis) => {
          const mine = myReports.find((report) => report.axis === axis && !report.canceledAt) ?? null;
          return (
            <AxisSection
              key={axis}
              axis={axis}
              axisStatus={status.data?.axes.find((item) => item.axis === axis) ?? null}
              mine={mine}
              selected={picked[axis] ?? mine?.kind ?? null}
              cancelable={mine !== null && isCancelable(mine, now) && !expired.has(mine.reportId)}
              error={errors[axis] ?? null}
              done={done[axis] ?? null}
              onPick={(kind) => pick(axis, kind)}
              onCancel={() => (mine ? cancel(mine) : undefined)}
            />
          );
        })}
        {locationOff ? <WriteLocationOff canAskAgain={locationOff.canAskAgain} onEnabled={submitAll} /> : null}
      </ScrollView>
      <BottomBar>
        <Button
          title={retry ? '다시 시도' : pickedText ? `${pickedText} 제보하기` : '제보하기'}
          disabled={pickedAxes.length === 0}
          onPress={submitAll}
          testID="field-report-submit"
        />
        <AppText variant="caption" tone="secondary" style={styles.center}>
          제보한 뒤 10분 동안은 취소할 수 있어요
        </AppText>
      </BottomBar>
    </View>
  );
}

function AxisSection({
  axis,
  axisStatus,
  mine,
  selected,
  cancelable,
  error,
  done,
  onPick,
  onCancel,
}: {
  axis: FieldReportAxis;
  axisStatus: AxisStatus | null;
  mine: FieldReport | null;
  selected: FieldReportKind | null;
  cancelable: boolean;
  error: string | null;
  done: string | null;
  onPick: (kind: FieldReportKind) => void;
  onCancel: () => Promise<void> | undefined;
}) {
  return (
    <View style={styles.section} testID={`axis-${axis}`}>
      <AppText variant="caption" tone="secondary" style={styles.label}>
        {AXIS_LABEL[axis]}
      </AppText>
      {axisStatus ? (
        <AppText variant="caption" tone="secondary" style={styles.label} testID={`axis-status-${axis}`}>
          {axisStatus.reporterCount === 0
            ? '아직 제보가 없어요'
            : `지금 ${axisStatus.reporterCount}명 제보 · ${axisStatus.counts
                .map((count) => `${KIND_LABEL[count.kind]} ${count.reporterCount}명`)
                .join(', ')}`}
        </AppText>
      ) : null}
      <View style={styles.kinds}>
        {AXIS_KINDS[axis].map((kind) => {
          const active = kind === selected;
          return (
            <Pressable
              key={kind}
              accessibilityRole="radio"
              accessibilityState={{ selected: active }}
              onPress={() => onPick(kind)}
              style={[styles.kind, active && styles.kindActive]}
              testID={`kind-${kind}`}
            >
              <Ionicons name={KIND_ICON[kind].name} size={32} color={KIND_ICON[kind].color} />
              <AppText variant="button" style={active && styles.kindTextActive}>
                {KIND_LABEL[kind]}
              </AppText>
            </Pressable>
          );
        })}
      </View>
      {mine ? (
        <View style={styles.mine}>
          <AppText variant="caption" style={styles.flex} testID={`my-report-${axis}`}>
            {`내 제보: ${KIND_LABEL[mine.kind]}${kstTimeText(mine.reportedAt) ? ` (${kstTimeText(mine.reportedAt)})` : ''}`}
          </AppText>
          {cancelable ? (
            <Pressable accessibilityRole="button" hitSlop={8} onPress={onCancel} testID={`cancel-${axis}`}>
              <AppText variant="caption" style={styles.cancel}>
                제보 취소
              </AppText>
            </Pressable>
          ) : null}
        </View>
      ) : null}
      {error ? (
        <AppText tone="danger" accessibilityRole="alert" style={styles.label} testID={`report-error-${axis}`}>
          {error}
        </AppText>
      ) : null}
      {done ? (
        <AppText tone="primary" style={styles.label} testID={`report-done-${axis}`}>
          {done}
        </AppText>
      ) : null}
    </View>
  );
}

/** 제보 종류 타일 아이콘(날씨 아이콘 색을 그대로 쓴다) */
const KIND_ICON: Record<FieldReportKind, { name: ComponentProps<typeof Ionicons>['name']; color: string }> = {
  RAIN: { name: 'rainy', color: colors.weatherRain },
  SNOW: { name: 'snow', color: colors.weatherSnow },
  OVERCAST: { name: 'cloudy', color: colors.weatherCloud },
  CLEAR: { name: 'sunny', color: colors.weatherSun },
  DUST_BAD: { name: 'cloud', color: colors.textSecondary },
  AIR_CLEAN: { name: 'leaf-outline', color: colors.success },
};

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  content: { padding: spacing.lg, paddingBottom: BOTTOM_BAR_SPACE + spacing.xl, gap: spacing.xl },
  flex: { flex: 1 },
  center: { textAlign: 'center' },
  block: { gap: spacing.sm },
  where: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  whereText: { flex: 1, color: colors.primaryText },
  section: { gap: spacing.sm },
  label: { paddingHorizontal: spacing.sm },
  // A′: 2열 큰 흰 타일. 고른 타일은 연파랑 바탕 + 파랑 테두리
  kinds: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  kind: {
    flexBasis: '45%',
    flexGrow: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    minHeight: 96,
    padding: spacing.md,
    borderRadius: radii.lg,
    borderWidth: 2,
    borderColor: colors.surface,
    backgroundColor: colors.surface,
  },
  kindActive: { backgroundColor: colors.primarySoft, borderColor: colors.primary },
  kindTextActive: { color: colors.primaryText },
  mine: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingHorizontal: spacing.sm },
  cancel: { color: colors.danger, fontWeight: '700' },
});
