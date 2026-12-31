// SCR-04 체감 기록 작성 (07 SCR-04, §3.1, 04 FR-FEL-01·BR-FEL-03·04)
// - 보는 동네와 무관하게 내 동네에 기록한다.
// - 아무 태그도 미리 선택하지 않는다(BR-FEL-03). 선택지·문구는 서버 태그 정의를 쓴다.
// - 비회원은 저장 때 가입 유도(선택 보존). 실패하면 선택 유지 + 같은 요청 식별자로 다시 시도.
import Ionicons from '@expo/vector-icons/Ionicons';
import { useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { api } from '@/api';
import { isApiError } from '@/api/errors';
import { useIdempotencyKey } from '@/api/idempotency';
import {
  AppText,
  BOTTOM_BAR_SPACE,
  BottomBar,
  Button,
  ModalHeader,
  Screen,
  SectionState,
  Toggle,
  withDirection,
} from '@/components/ui';
import { useSession } from '@/session/useSession';
import type { HomeView } from '@/home/types';
import { useNeighborhoodDetail } from '@/neighborhood/hooks';
import { PickMine } from '@/neighborhood/PickMine';
import { useViewingState, viewingStore } from '@/neighborhood/viewingStore';
import { routes } from '@/navigation/routes';
import { type PendingPayloads, useRestoredAction } from '@/pending/pendingAction';
import { writeGate } from '@/pending/writeGate';
import { queryKeys } from '@/query/queryKeys';
import { colors, radii, sizes, spacing, temperatureTints } from '@/theme';

import { postFeelingRecord } from './api';
import { useFeelingTags } from './labels';
import { RECORDS_NEEDED, useRecordProgress } from './RecordProgress';
import type { FeelingRecordResult, HumidityTagName, TagDefinition, TemperatureTagName, WindTagName } from './types';

type Selection = PendingPayloads['feelingRecord'];

const EMPTY: Selection = { temperature: null, humidity: null, wind: null };
export const RECORD_LOCATION_UNAVAILABLE = '내 동네를 골라야 기록할 수 있어요';
const RECORD_ROUTE = '/feeling-record';

/** 기록 간격 안의 내 기록이 있는가: 홈 응답의 피드백 상태(현재 동네일 때만 실림)를 쓴다. */
function useHasRecentRecord(currentId: string | null): boolean {
  const queryClient = useQueryClient();
  const [openedAt] = useState(() => Date.now());
  if (!currentId) {
    return false;
  }
  const home = queryClient.getQueryData<HomeView>(queryKeys.home.byNeighborhood(currentId));
  const until = home?.feedbackStatus?.data?.recentRecord?.overwritableUntil;
  return until ? Date.parse(until) > openedAt : false;
}

export function FeelingRecordScreen() {
  const queryClient = useQueryClient();
  const viewing = useViewingState();
  const tags = useFeelingTags();
  const key = useIdempotencyKey();
  const attempted = useRef<string | null>(null);
  const [selection, setSelection] = useState<Selection>(EMPTY);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [needsMine, setNeedsMine] = useState(false);
  const [saved, setSaved] = useState<FeelingRecordResult | null>(null);
  // 켜면 저장 뒤 바로 글쓰기로 간다(방금 남긴 기록이 붙는다)
  const [alsoPost, setAlsoPost] = useState(false);

  const currentId = viewing.current?.neighborhoodId ?? null;
  const currentName = useNeighborhoodDetail(currentId);
  const hasRecent = useHasRecentRecord(currentId);
  const progress = useRecordProgress(useSession().status === 'member');
  // 습도·바람은 접어 둔다. 복원한 선택이 있으면 펼친다.
  const [showMore, setShowMore] = useState(false);
  const more = showMore || selection.humidity !== null || selection.wind !== null;

  useRestoredAction('feelingRecord', ({ action, notice: restoredNotice }) => {
    setSelection(action.payload);
    setSaved(null);
    setNotice(restoredNotice ?? '고른 내용을 확인하고 저장해 주세요.');
  });

  const select = (patch: Partial<Selection>) => {
    setSelection((prev) => ({ ...prev, ...patch }));
    setError(null);
  };

  async function save(): Promise<void> {
    if (!selection.temperature) {
      return;
    }
    const action = { kind: 'feelingRecord' as const, route: RECORD_ROUTE, neighborhoodId: null, payload: selection };
    if (!(await writeGate.requireMember(action))) {
      return;
    }
    // 같은 선택의 다시 시도는 같은 요청 식별자, 선택이 바뀌면 새 식별자(서버가 중복을 한 번으로 처리).
    const signature = JSON.stringify(selection);
    if (attempted.current !== signature) {
      key.renew();
      attempted.current = signature;
    }
    setError(null);
    setNotice(null);
    setNeedsMine(false);
    const mine = viewingStore.getState().current?.neighborhoodId;
    if (!mine) {
      setNeedsMine(true);
      setError(RECORD_LOCATION_UNAVAILABLE);
      return;
    }
    try {
      const result = await postFeelingRecord(
        api,
        { temperature: selection.temperature, humidity: selection.humidity, wind: selection.wind },
        mine,
        key.current(),
      );
      attempted.current = null;
      key.renew();
      if (alsoPost) {
        router.replace(routes.postEditor({ feelingRecordId: result.recordId }));
      } else {
        setSaved(result);
      }
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.home.all }),
        queryClient.invalidateQueries({ queryKey: queryKeys.me.feelingRecords() }),
      ]);
    } catch (cause) {
      if (await writeGate.handleWriteError(cause, action)) {
        return;
      }
      // 현재 동네 불일치 등 feeling이 준 사유는 그대로 보여준다.
      setError(isApiError(cause) && cause.detail ? cause.detail : '저장하지 못했어요. 다시 시도해 주세요.');
    }
  }

  if (saved) {
    return (
      <View style={styles.root}>
        <ModalHeader title="체감 기록" />
        <Screen>
          <View style={styles.block} testID="record-saved">
            <AppText variant="display">기록했어요</AppText>
            {saved.overwritten ? <AppText tone="secondary">이전 기록을 바꿨어요</AppText> : null}
            <Button
              title="글로도 남기기"
              onPress={() => router.replace(routes.postEditor({ feelingRecordId: saved.recordId }))}
              testID="record-write-post"
            />
            <Button title="닫기" variant="secondary" onPress={() => router.back()} testID="record-close" />
          </View>
        </Screen>
      </View>
    );
  }

  const name = currentName.data?.eupmyeondongName;
  const picked = tags.data?.temperature.find((tag) => tag.name === selection.temperature)?.label ?? null;

  // A′: 큰 질문 제목, 축마다 흰 카드, 아래 고정 버튼(고른 온도를 버튼 문구에)
  return (
    <View style={styles.root}>
      <ModalHeader title="체감 기록" />
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.block}>
          <AppText variant="display">{`지금 ${name ?? '우리 동네'},\n어떻게 느껴요?`}</AppText>
          <View style={styles.where}>
            <Ionicons name="location" size={16} color={colors.primaryText} />
            <AppText variant="caption" style={styles.whereText} testID="record-neighborhood">
              {currentId ? '내 동네에 기록돼요' : '내 동네를 골라야 저장할 수 있어요'}
            </AppText>
          </View>
          {hasRecent ? <AppText tone="secondary">이전 기록을 바꿔요</AppText> : null}
          {notice ? (
            <AppText tone="primary" testID="record-notice">
              {notice}
            </AppText>
          ) : null}
        </View>

        {tags.isPending ? <ActivityIndicator color={colors.primary} /> : null}
        {tags.isError ? (
          <SectionState status="failed" failedMessage="선택지를 불러오지 못했어요" onRetry={() => tags.refetch()} />
        ) : null}
        {tags.data ? (
          <>
            <TagGroup
              title="온도"
              tags={tags.data.temperature}
              selected={selection.temperature}
              onSelect={(tagName) => select({ temperature: tagName as TemperatureTagName })}
              tiles
              testPrefix="temperature"
            />
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ expanded: more }}
              onPress={() => setShowMore((value) => !value)}
              style={styles.more}
              testID="record-more"
            >
              <AppText variant="bodyStrong" tone="secondary" style={styles.moreText}>
                습도 · 바람 더하기 (안 골라도 돼요)
              </AppText>
              <Ionicons name={more ? 'remove' : 'add'} size={20} color={colors.textSecondary} />
            </Pressable>
            {more ? (
              <>
              <TagGroup
                title="습도"
                tags={tags.data.humidity}
                selected={selection.humidity}
                onSelect={(tagName) => select({ humidity: tagName as HumidityTagName | null })}
                optional
                testPrefix="humidity"
              />
              <TagGroup
                title="바람"
                tags={tags.data.wind}
                selected={selection.wind}
                onSelect={(tagName) => select({ wind: tagName as WindTagName | null })}
                optional
                testPrefix="wind"
              />
              </>
            ) : null}
            <View style={[styles.card, styles.toggleCard]}>
              <View style={styles.flex}>
                <AppText>글로도 남기기</AppText>
                <AppText variant="caption" tone="secondary">
                  기록과 함께 동네 글을 올려요
                </AppText>
              </View>
              <Toggle
                value={alsoPost}
                onChange={setAlsoPost}
                accessibilityLabel="글로도 남기기"
                testID="record-also-post"
              />
            </View>
          </>
        ) : null}

        {error ? (
          <AppText tone="danger" accessibilityRole="alert" testID="record-error">
            {error}
          </AppText>
        ) : null}
        {needsMine ? <PickMine /> : null}
      </ScrollView>
      <BottomBar surface>
        {progress !== null && !hasRecent ? (
          <AppText variant="captionStrong" style={styles.progress} testID="record-progress-line">
            {`이번이 ${RECORDS_NEEDED}번 중 ${progress + 1}번째 기록이에요`}
          </AppText>
        ) : null}
        <Button
          title={error ? '다시 시도' : picked ? `${withDirection(picked)} 기록하기` : '온도를 골라 주세요'}
          disabled={!selection.temperature}
          onPress={save}
          testID="record-save"
        />
      </BottomBar>
    </View>
  );
}

function TagGroup({
  title,
  tags,
  selected,
  onSelect,
  optional = false,
  tiles = false,
  testPrefix,
}: {
  title: string;
  tags: TagDefinition[];
  selected: string | null;
  onSelect: (name: string | null) => void;
  optional?: boolean;
  /** 온도처럼 단계가 있는 고르기: 한 줄에 고르게 놓인 칸 */
  tiles?: boolean;
  testPrefix: string;
}) {
  const ordered = [...tags].sort((a, b) => a.level - b.level);
  const option = (tag: TagDefinition, tint?: string) => {
    const active = tag.name === selected;
    return (
      <Pressable
        key={tag.name}
        accessibilityRole="radio"
        accessibilityState={{ selected: active }}
        // 선택 항목은 다시 누르면 고르지 않은 상태로 돌린다.
        onPress={() => onSelect(active && optional ? null : tag.name)}
        style={[tiles ? styles.tile : styles.tag, tint ? { backgroundColor: tint } : null, active && styles.tagActive]}
        testID={`${testPrefix}-${tag.name}`}
      >
        <AppText
          variant={tiles ? (active ? 'captionStrong' : 'caption') : active ? 'bodyStrong' : 'body'}
          tone={active ? 'onPrimary' : undefined}
          style={tiles && styles.tileText}
        >
          {tag.label}
        </AppText>
      </Pressable>
    );
  };
  return (
    <View style={styles.card}>
      <View style={styles.cardHead}>
        <AppText variant="heading">{title}</AppText>
        <AppText variant={optional ? 'caption' : 'captionStrong'} style={optional ? styles.optional : styles.required}>
          {optional ? '선택' : '필수'}
        </AppText>
      </View>
      {tiles ? (
        TEMPERATURE_GROUPS.map((group) => (
          <View key={group.key} style={styles.group}>
            {group.label ? (
              <AppText variant="captionStrong" style={[{ color: group.color }]}>
                {group.label}
              </AppText>
            ) : null}
            <View style={styles.tags}>
              {ordered.filter((tag) => group.has(tag.level)).map((tag) => option(tag, temperatureTints[tag.level]))}
            </View>
          </View>
        ))
      ) : (
        <View style={styles.tags}>{ordered.map((tag) => option(tag))}</View>
      )}
    </View>
  );
}

// 온도 7단계를 추워요(1~3)·딱 좋음(4)·더워요(5~7)로 묶는다. 옅은 색은 방향만 알리고 어느 답도 미리 고르지 않는다.
const TEMPERATURE_GROUPS = [
  {
    key: 'cold',
    label: '추워요',
    color: colors.primaryText,
    has: (level: number) => level < 4,
  },
  { key: 'right', label: null, color: colors.textSecondary, has: (level: number) => level === 4 },
  {
    key: 'hot',
    label: '더워요',
    color: colors.warningText,
    has: (level: number) => level > 4,
  },
];

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.surface },
  content: { padding: spacing.lg, paddingBottom: BOTTOM_BAR_SPACE, gap: spacing.md },
  flex: { flex: 1 },
  block: { gap: spacing.sm },
  where: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  whereText: { flex: 1, color: colors.primaryText },
  // A′: 축마다 흰 카드, 안에는 테두리 없는 회색 칩(고르면 파랑)
  card: { backgroundColor: colors.surfaceSoft, borderRadius: radii.lg, padding: spacing.card, gap: spacing.md },
  group: { gap: spacing.sm },
  more: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: sizes.touch, paddingHorizontal: spacing.card },
  moreText: { flex: 1 },
  progress: { color: colors.primaryText, textAlign: 'center' },
  cardHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  required: { color: colors.primaryText },
  optional: { color: colors.textSecondary },
  toggleCard: { flexDirection: 'row', alignItems: 'center' },
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  tag: {
    minHeight: sizes.touch,
    justifyContent: 'center',
    paddingHorizontal: spacing.lg,
    borderRadius: radii.pill,
    backgroundColor: colors.surfaceMuted,
  },
  // 온도 칸: 묶음마다 한 줄에 고르게
  tile: {
    flexBasis: '30%',
    flexGrow: 1,
    minHeight: 56,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.xs,
    borderRadius: radii.md,
    backgroundColor: colors.surfaceMuted,
  },
  tileText: { textAlign: 'center' },
  tagActive: { backgroundColor: colors.primary },
});
