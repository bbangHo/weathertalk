// SCR-01 4·5·8·9번 + 민감도 보정 제안 카드 (07 SCR-01, §1.2·1.3, 04 FR-FEL-04·05·08)
// 내 그룹 강조·옷 추천 기준 그룹은 home 응답(personal)을 그대로 쓴다. 판단은 하지 않는다(§1.5).
import Ionicons from '@expo/vector-icons/Ionicons';
import { useQueryClient } from '@tanstack/react-query';
import { type ReactNode, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { api } from '@/api';
import { isApiError } from '@/api/errors';
import { changeTemperatureSensitivity, SENSITIVITY_LABEL, SENSITIVITY_ORDER } from '@/auth/api';
import { AppText, Button, SectionState, withObject } from '@/components/ui';
import { acceptCalibrationOffer, declineCalibrationOffer } from '@/feeling/api';
import { createTagLabeler, SOURCE_TEXT, type TagLabeler, useFeelingTags } from '@/feeling/labels';
import { RecordProgressCard, useRecordProgress } from '@/feeling/RecordProgress';
import type { CalibrationOffer, FeedbackAnswer, SensitivityFeeling } from '@/feeling/types';
import type { ViewingKind } from '@/neighborhood/viewingStore';
import { useRestoredAction } from '@/pending/pendingAction';
import { queryKeys } from '@/query/queryKeys';
import { generalStore, type TemperatureSensitivity } from '@/storage';
import { colors, radii, sizes, spacing } from '@/theme';

import { kstTimeText, temperatureText } from '../format';
import { uiStatus } from '../hourly';
import type { HomeSection, HomeView, Outfit } from '../types';
import { NOT_CURRENT_FEEDBACK, useFeelingFeedback } from '../useFeelingFeedback';

import { Card, Reload } from './WeatherSections';

type Retry = () => void | Promise<unknown>;

// 추움 → 맞음 → 더움 순서. 처음엔 아무것도 고르지 않은 상태다.
// 세 답은 같은 회색 바탕·검정 글자: 색으로 어느 답을 권하지 않는다(정직한 응답을 받기 위한 중립 기본값).
const ANSWERS: { answer: FeedbackAnswer; label: string }[] = [
  { answer: 'COLDER', label: '더 추워요' },
  { answer: 'RIGHT', label: '딱 맞아요' },
  { answer: 'HOTTER', label: '더 더워요' },
];

export function useHomeTagLabeler(): TagLabeler {
  const tags = useFeelingTags();
  return createTagLabeler(tags.data);
}

/** 비회원이 고른 민감도를 기기에 저장하고 홈을 다시 부른다(SCR-01 4번 선택 칩). */
function usePickGuestSensitivity() {
  const queryClient = useQueryClient();
  return async (value: TemperatureSensitivity) => {
    await generalStore.set('guestTemperatureSensitivity', value);
    await queryClient.invalidateQueries({ queryKey: queryKeys.home.all });
  };
}

// ── C+ 말풍선: 내 그룹(없으면 기준 그룹) 체감과 그 출처(사회적 증거). 오른쪽 '체질별 ›'로 3그룹 결과를 펼친다 ──

/** 한 줄 요약에 쓰는 해요체 체감 문구(서버 태그 이름 그대로 대응) */
const TEMPERATURE_PHRASE: Record<string, string> = {
  VERY_COLD: '매우 추워요',
  COLD: '추워요',
  SLIGHTLY_COLD: '조금 추워요',
  JUST_RIGHT: '딱 좋아요',
  SLIGHTLY_HOT: '조금 더워요',
  HOT: '더워요',
  VERY_HOT: '매우 더워요',
};

/**
 * 서버가 이 값을 내 기록에 맞춰 옮겼으면 그 단계(−1·+1), 아니면 0 (04 FR-FEL-14).
 * 서버는 내 그룹의 기준표·매핑 값만 옮기고 동네 체감 값은 그대로 둔다. 필드가 없는 옛 서버는 0.
 */
export function personalShift(home: HomeView, feeling: SensitivityFeeling | null): number {
  const offset = home.personal.personalOffset ?? 0;
  if (offset === 0 || !feeling || feeling.source === 'NEIGHBORHOOD_FEELING') {
    return 0;
  }
  return feeling.temperatureSensitivity === home.personal.highlightedGroup ? offset : 0;
}

export function personalShiftText(shift: number): string {
  return shift < 0 ? '내 기록 반영 · 한 단계 춥게' : '내 기록 반영 · 한 단계 덥게';
}

/** 결과가 어디서 왔는지와 그 뜻(점검 5-2): 주민 기록이 아니면 기록이 아직 적다고 밝힌다. */
function sourceDetail(feeling: SensitivityFeeling): string {
  if (feeling.source === 'NEIGHBORHOOD_FEELING') {
    return feeling.sampleCount
      ? `${SOURCE_TEXT[feeling.source]} ${feeling.sampleCount}건`
      : SOURCE_TEXT[feeling.source];
  }
  return `${SOURCE_TEXT[feeling.source]} · 이 동네 기록이 아직 적어요`;
}

export function NeighborsSummaryRow({ home }: { home: HomeView }) {
  const label = useHomeTagLabeler();
  const groups = home.sensitivityFeelings.data?.groups ?? [];
  const mine = home.personal.highlightedGroup;
  const group = mine ?? home.personal.basisGroup;
  const feeling = groups.find((item) => item.temperatureSensitivity === group) ?? null;
  if (!feeling) {
    return null;
  }
  const shift = personalShift(home, feeling);
  const who = shift !== 0 ? '내 기록에 맞추면' : mine ? '나 같은 사람은' : `${SENSITIVITY_LABEL[group]} 기준으로는`;
  const tag = TEMPERATURE_PHRASE[feeling.temperatureTag] ?? label(feeling.temperatureTag);
  const source = shift !== 0 ? personalShiftText(shift) : sourceDetail(feeling);
  return (
    <View accessible accessibilityLabel={`${who} ${tag}, ${source}`} style={styles.summary} testID="neighbors-summary">
      <AppText variant="bodyStrong" style={styles.summaryTag}>{`${who} ${tag}`}</AppText>
      <AppText variant="caption" tone={shift !== 0 ? 'primary' : 'secondary'} testID="neighbors-summary-source">
        {source}
      </AppText>
    </View>
  );
}

// ── 3·4번: 민감도별 체감 3그룹 + 체감 피드백 ──

export function SensitivityFeelingsSection({
  home,
  viewingKind,
  isMember,
  onRetry,
}: {
  home: HomeView;
  viewingKind: ViewingKind;
  isMember: boolean;
  onRetry: Retry;
}) {
  const label = useHomeTagLabeler();
  const section = home.sensitivityFeelings;
  // 기준표로라도 항상 값이 있어야 하므로 데이터 없음도 실패와 같이 보여준다(SCR-01 빈 상태).
  const status = uiStatus(section) === 'ok' ? 'ok' : 'failed';
  const groups = section.data?.groups ?? [];
  const mine = home.personal.highlightedGroup;
  const myFeeling = mine ? (groups.find((group) => group.temperatureSensitivity === mine) ?? null) : null;

  const [showGroups, setShowGroups] = useState(false);

  // 넛지 시안 v4: 큰 질문 → 이웃 체감 → 답 버튼 → 진행 막대. 체질별 결과는 한 단계 안쪽.
  const temperature = home.currentWeather.data?.temperature ?? null;
  const tag = myFeeling ? (TEMPERATURE_PHRASE[myFeeling.temperatureTag] ?? label(myFeeling.temperatureTag) ?? '') : '';
  const asked = !myFeeling
    ? ''
    : personalShift(home, myFeeling) !== 0
      ? `내 기록에 맞추면 '${tag}'. `
      : `나 같은 사람은 '${tag}'래요. `;
  const now = temperature === null ? '지금 날씨' : `지금 ${temperatureText(temperature, 0)}`;
  return (
    <View style={styles.ask} testID="section-sensitivity-feelings">
      <AppText
        variant="display"
        testID="feedback-question"
        accessibilityRole="header"
        accessibilityLabel={`${now}. ${asked}나는 어떻게 느껴요?`}
      >
        {`${now},\n나는 어떻게 느껴요?`}
      </AppText>
      <SectionState status={status} onRetry={onRetry}>
        <View style={styles.meRow}>
          <NeighborsSummaryRow home={home} />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={showGroups ? '체질별 결과 접기' : '체질별 결과 보기'}
            accessibilityState={{ expanded: showGroups }}
            onPress={() => setShowGroups((value) => !value)}
            style={styles.groupsToggle}
            testID="feelings-groups-toggle"
          >
            <AppText variant="captionStrong" tone="secondary">
              체질별
            </AppText>
            <Ionicons name={showGroups ? 'chevron-up' : 'chevron-forward'} size={16} color={colors.textSecondary} />
          </Pressable>
        </View>
        {showGroups ? (
          <GroupRows home={home} groups={groups} mine={mine} label={label} />
        ) : null}
        {mine === null && !isMember ? <SensitivityChips /> : null}
        {myFeeling ? (
          <FeedbackArea home={home} shown={myFeeling} viewingKind={viewingKind} isMember={isMember} />
        ) : null}
      </SectionState>
    </View>
  );
}

type RowDetail = { source: string; humidity: string; wind: string };

/** 한 줄의 작은 설명 재료. 내 기록이 반영된 줄은 출처 대신 반영 문구를 쓴다(이전 카드와 같음). */
function rowDetail(home: HomeView, feeling: SensitivityFeeling, label: TagLabeler): RowDetail {
  const shift = personalShift(home, feeling);
  return {
    source: shift !== 0 ? personalShiftText(shift) : SOURCE_TEXT[feeling.source],
    humidity: label(feeling.humidityTag) ?? '',
    wind: label(feeling.windTag) ?? '',
  };
}

/**
 * 체질별 결과: 세로 3줄(왼쪽 체질, 오른쪽 체감). 세 줄에 같은 출처·습도·바람은 아래에 한 번만, 다르면 그 줄에 작게.
 * 내 기록이 반영된 줄의 반영 문구는 늘 그 줄에 둔다. 출처가 같은지는 나머지 줄끼리만 본다.
 */
function GroupRows({
  home,
  groups,
  mine,
  label,
}: {
  home: HomeView;
  groups: SensitivityFeeling[];
  mine: TemperatureSensitivity | null;
  label: TagLabeler;
}) {
  const rows = SENSITIVITY_ORDER.map((group) => {
    const feeling = groups.find((item) => item.temperatureSensitivity === group) ?? null;
    return { group, feeling, detail: feeling ? rowDetail(home, feeling, label) : null };
  });
  const present = rows.flatMap((row) => (row.feeling && row.detail ? [{ ...row, detail: row.detail }] : []));
  const same = (key: keyof RowDetail, pool: typeof present) =>
    pool.length > 0 && pool.every((row) => row.detail[key] === pool[0].detail[key]) ? pool[0].detail[key] : null;
  const unshifted = present.filter((row) => personalShift(home, row.feeling) === 0);
  const common = {
    source: same('source', unshifted),
    humidity: same('humidity', present),
    wind: same('wind', present),
  };
  const commonText = [common.source, common.humidity, common.wind].filter(Boolean).join(' · ');

  return (
    <View style={styles.groups}>
      {rows.map(({ group, feeling, detail }) => {
        const highlighted = group === mine;
        const name = highlighted ? `나 · ${SENSITIVITY_LABEL[group]}` : SENSITIVITY_LABEL[group];
        const tag = feeling ? (label(feeling.temperatureTag) ?? feeling.temperatureTag) : '정보 없음';
        const shifted = feeling ? personalShift(home, feeling) !== 0 : false;
        const own = detail
          ? [
              shifted || common.source === null ? detail.source : '',
              common.humidity === null ? detail.humidity : '',
              common.wind === null ? detail.wind : '',
            ]
              .filter(Boolean)
              .join(' · ')
          : '';
        return (
          <View
            key={group}
            accessible
            accessibilityLabel={[name, tag, own, feeling ? commonText : ''].filter(Boolean).join(', ')}
            accessibilityState={{ selected: highlighted }}
            style={[styles.group, highlighted && styles.groupMine]}
            testID={`group-${group}`}
          >
            <View style={styles.groupMain}>
              <AppText variant={highlighted ? 'bodyStrong' : 'body'} tone="secondary" style={[styles.groupName, highlighted && styles.groupNameMine]}>
                {name}
              </AppText>
              <AppText variant="title" style={styles.groupTag}>
                {tag}
              </AppText>
            </View>
            {own ? (
              <AppText variant="caption" tone="secondary" testID={`group-${group}-detail`}>
                {own}
              </AppText>
            ) : null}
          </View>
        );
      })}
      {commonText ? (
        <AppText variant="caption" tone="secondary" style={styles.groupsCommon} testID="groups-common">
          {commonText}
        </AppText>
      ) : null}
    </View>
  );
}

function SensitivityChips() {
  const pick = usePickGuestSensitivity();
  return (
    <View style={styles.chipsBox} testID="sensitivity-chips">
      <AppText>나는 어느 쪽?</AppText>
      <View style={styles.chips}>
        {SENSITIVITY_ORDER.map((value) => (
          <Pressable
            key={value}
            accessibilityRole="button"
            onPress={() => pick(value).catch(() => undefined)}
            style={styles.chip}
            testID={`pick-${value}`}
          >
            <AppText variant="caption">{SENSITIVITY_LABEL[value]}</AppText>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

function FeedbackArea({
  home,
  shown,
  viewingKind,
  isMember,
}: {
  home: HomeView;
  shown: SensitivityFeeling;
  viewingKind: ViewingKind;
  isMember: boolean;
}) {
  const { state, submit } = useFeelingFeedback(shown, home.neighborhood.id);
  const [restoredNotice, setRestoredNotice] = useState<string | null>(null);
  // 가입 후 복귀: 자동 제출하지 않고 내 그룹 카드를 다시 보여주며 묻는다(§3 규칙 4).
  useRestoredAction('feedback', ({ action, notice }) => {
    const before = ANSWERS.find((item) => item.answer === action.payload.answer)?.label ?? '';
    setRestoredNotice(
      notice ??
        `가입 전에 '${before}'를 골랐어요. 내 그룹(${SENSITIVITY_LABEL[shown.temperatureSensitivity]}) 체감을 보고 다시 답해 주세요.`,
    );
  });

  const status = home.feedbackStatus;
  const available = viewingKind === 'current' && (!isMember || status?.data?.available !== false);
  const recent = isMember ? (status?.data?.recentRecord ?? null) : null;
  const progress = useRecordProgress(isMember);

  return (
    <View style={styles.feedback} testID="feedback-area">
      {restoredNotice ? (
        <AppText tone="primary" testID="feedback-restored">
          {restoredNotice}
        </AppText>
      ) : null}
      <View style={styles.answers}>
        {ANSWERS.map(({ answer, label: text }) => (
          <View key={answer} style={styles.answer}>
            <Button
              title={text}
              variant="secondary"
              disabled={!available}
              onPress={() => {
                setRestoredNotice(null);
                return submit(answer);
              }}
              testID={`feedback-${answer}`}
            />
          </View>
        ))}
      </View>
      {!available ? (
        <AppText variant="caption" tone="secondary">
          {NOT_CURRENT_FEEDBACK}
        </AppText>
      ) : null}
      {state.status === 'saved' ? (
        <AppText tone="primary" testID="feedback-saved">
          기록했어요
        </AppText>
      ) : null}
      {available && recent ? (
        <AppText variant="caption" tone="secondary">
          다시 답하면 이전 기록을 바꿔요
        </AppText>
      ) : null}
      {state.status === 'error' ? (
        <AppText tone="danger" accessibilityRole="alert" testID="feedback-error">
          {state.message}
        </AppText>
      ) : null}
      {progress !== null ? <RecordProgressCard count={progress} /> : null}
    </View>
  );
}

// ── 6번: 옷 추천 + 외출 시각 기준 ──

function outfitText(outfit: Outfit): string {
  const part = (name: string, items: string[]) => `${name} ${items.length > 0 ? items.join(', ') : '없음'}`;
  return [
    part('겉옷', outfit.outer),
    part('상의', outfit.top),
    part('하의', outfit.bottom),
    part('소품', outfit.accessories),
  ].join(' · ');
}

function failedText(section: HomeSection<unknown>): string {
  return section.failure === 'PREREQUISITE_FAILED' ? '체감 정보를 불러오지 못해 보여줄 수 없어요' : '불러오지 못했어요';
}

export function OutfitSection({
  home,
  onRetry,
  onPickSensitivity,
  children,
}: {
  home: HomeView;
  onRetry: Retry;
  /** '내 민감도 고르기' → 4번 선택 칩으로 */
  onPickSensitivity: () => void;
  /** 카드 아래에 붙일 내용(C+: 어제와 비교 한 줄) */
  children?: ReactNode;
}) {
  const label = useHomeTagLabeler();
  const { outfit, departureOutfit, personal } = home;
  const recommendation = outfit.data;
  const accessory = recommendation?.outfit.accessories[0];
  const outfitShift = personalShift(
    home,
    home.sensitivityFeelings.data?.groups.find((g) => g.temperatureSensitivity === personal.basisGroup) ?? null,
  );
  return (
    <Card title={accessory ? `오늘은 ${withObject(accessory)} 챙기세요` : '오늘 옷차림'} testID="section-outfit">
      <AppText variant="caption" tone="secondary">
        {personal.selectionSuggested
          ? '보통 기준'
          : `${SENSITIVITY_LABEL[personal.basisGroup]} 기준${outfitShift !== 0 ? ` · ${personalShiftText(outfitShift)}` : ''}`}
      </AppText>
      {personal.selectionSuggested ? (
        <Button
          title="내 민감도 고르기"
          variant="secondary"
          onPress={onPickSensitivity}
          testID="outfit-pick-sensitivity"
        />
      ) : null}
      <SectionState
        status={uiStatus(outfit)}
        emptyMessage="옷 추천 정보가 없어요"
        emptyAction={<Reload onPress={onRetry} />}
        plain
        failedMessage={failedText(outfit)}
        onRetry={onRetry}
      >
        {recommendation ? (
          <View style={styles.lines}>
            <OutfitChips outfit={recommendation.outfit} />
            {recommendation.outfit.guide ? <AppText tone="secondary">{recommendation.outfit.guide}</AppText> : null}
          </View>
        ) : null}
      </SectionState>
      {departureOutfit && departureOutfit.status !== 'EMPTY' ? (
        <View style={styles.lines} testID="departure-outfit">
          {departureOutfit.status === 'OK' && departureOutfit.data ? (
            <>
              {departureOutfit.data.departures.map((item) => (
                <AppText key={item.departureAt}>
                  {`${kstTimeText(item.departureAt) ?? ''} 외출 기준 · ${label(item.feeling.temperatureTag)}`}
                </AppText>
              ))}
              {departureOutfit.data.recommendation ? (
                <>
                  <AppText tone="secondary">
                    {outfitText(departureOutfit.data.recommendation.recommendation.outfit)}
                  </AppText>
                  {departureOutfit.data.recommendation.layeringGuide ? (
                    <AppText tone="secondary">{departureOutfit.data.recommendation.layeringGuide}</AppText>
                  ) : null}
                </>
              ) : null}
            </>
          ) : (
            <SectionState
              status="failed"
              failedMessage={`외출 시각 기준: ${failedText(departureOutfit)}`}
              onRetry={onRetry}
            />
          )}
        </View>
      ) : null}
      {children}
    </Card>
  );
}

/** C+: 옷 이름을 칩으로. 빈 칸(없음)은 그리지 않는다 */
function OutfitChips({ outfit }: { outfit: Outfit }) {
  const items = [...outfit.outer, ...outfit.top, ...outfit.bottom, ...outfit.accessories];
  return (
    <View style={styles.chips} accessibilityLabel={outfitText(outfit)} testID="outfit-chips">
      {items.map((item) => (
        <View key={item} style={[styles.outfitChip, outfit.accessories.includes(item) && styles.outfitChipPick]}>
          <AppText variant="bodyStrong" style={[outfit.accessories.includes(item) && styles.outfitChipPickText]}>
            {item}
          </AppText>
        </View>
      ))}
    </View>
  );
}

// ── 7번: 어제와 비교 ──

export function YesterdaySection({ home, onRetry }: { home: HomeView; onRetry: Retry }) {
  const section = home.yesterdayComparison;
  const data = section.data;
  const comparable = data?.comparable === true && Boolean(data.phrase);
  const status = uiStatus(section) === 'ok' && !comparable ? 'empty' : uiStatus(section);
  return (
    // C+: 옷차림 카드 아래 한 줄로 붙는다(카드 따로 없음)
    <View style={styles.yesterday} testID="section-yesterday">
      <AppText variant="captionStrong" tone="secondary">
        어제와 비교
      </AppText>
      <SectionState
        status={status}
        emptyMessage="어제와 비교할 정보가 없어요"
        plain
        failedMessage={failedText(section)}
        onRetry={onRetry}
      >
        {comparable ? <AppText variant="bodyStrong" style={styles.yesterdayText}>{data!.phrase}</AppText> : null}
      </SectionState>
    </View>
  );
}

// ── 민감도 보정 제안 카드(회원, 있을 때만) ──

export function CalibrationOfferCard({ section }: { section: HomeSection<CalibrationOffer> | null }) {
  const queryClient = useQueryClient();
  const [message, setMessage] = useState<string | null>(null);
  const [choosing, setChoosing] = useState(false);
  const offer = section?.status === 'OK' ? section.data : null;
  if (!offer || offer.status !== 'OFFERED') {
    return null;
  }

  const refresh = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: queryKeys.home.all }),
      queryClient.invalidateQueries({ queryKey: queryKeys.me.profile() }),
      queryClient.invalidateQueries({
        queryKey: queryKeys.me.calibrationOffer(),
      }),
    ]);

  const run = async (call: () => Promise<unknown>) => {
    setMessage(null);
    try {
      await call();
      await refresh();
    } catch (error) {
      setMessage(isApiError(error) && error.detail ? error.detail : '저장하지 못했어요. 다시 시도해 주세요.');
      if (isApiError(error) && error.code === 'CALIBRATION_OFFER_NOT_ACTIVE') {
        refresh().catch(() => undefined);
      }
    }
  };

  return (
    <Card title="내 민감도, 이게 더 맞을까요?" testID="calibration-offer">
      <AppText>{`최근 기록을 보면 '${SENSITIVITY_LABEL[offer.suggestedGroup]}' 그룹에 더 가까워요`}</AppText>
      <AppText variant="caption" tone="secondary">
        {`지금은 '${SENSITIVITY_LABEL[offer.currentGroup]}' · 최근 기록 ${offer.recordCount}건 기준 · 이전 체감 기록은 그대로 남아요`}
      </AppText>
      <Button
        title={`'${SENSITIVITY_LABEL[offer.suggestedGroup]}'으로 바꾸기`}
        onPress={() => run(() => acceptCalibrationOffer(api, offer.offerId))}
        testID="calibration-accept"
      />
      <Button
        title="지금대로 둘게요"
        variant="secondary"
        onPress={() => run(() => declineCalibrationOffer(api, offer.offerId))}
        testID="calibration-decline"
      />
      <Pressable accessibilityRole="button" onPress={() => setChoosing((value) => !value)}>
        <AppText tone="secondary">직접 고르기</AppText>
      </Pressable>
      {choosing ? (
        <View style={styles.chips}>
          {SENSITIVITY_ORDER.map((value) => (
            <View key={value} style={styles.answer}>
              <Button
                title={SENSITIVITY_LABEL[value]}
                variant="secondary"
                disabled={value === offer.currentGroup}
                onPress={() => run(() => changeTemperatureSensitivity(api, value, 'DIRECT'))}
                testID={`sensitivity-change-${value}`}
              />
            </View>
          ))}
        </View>
      ) : null}
      {message ? (
        <AppText tone="danger" accessibilityRole="alert">
          {message}
        </AppText>
      ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  ask: { gap: spacing.md, paddingHorizontal: spacing.xs, paddingBottom: spacing.sm },
  meRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  summary: { flex: 1 },
  summaryTag: { color: colors.primaryText },
  outfitChip: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radii.pill,
    backgroundColor: colors.surface,
  },
  outfitChipPick: { backgroundColor: colors.primarySoft },
  outfitChipPickText: { color: colors.primaryText },
  yesterday: {
    gap: spacing.xs,
    paddingTop: spacing.md,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  yesterdayText: { color: colors.primaryText },
  groups: { gap: spacing.sm },
  // 44×44 터치 영역
  groupsToggle: { flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: spacing.xs, minHeight: sizes.touch, minWidth: sizes.touch },
  group: {
    gap: spacing.xs,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    borderRadius: radii.md,
    borderWidth: 2,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  groupMine: { borderColor: colors.primary },
  // 좁은 폰·큰 글씨에서는 체감이 다음 줄로 내려간다
  groupMain: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    columnGap: spacing.sm,
  },
  groupName: { flexShrink: 1 },
  groupNameMine: { color: colors.primary },
  groupTag: { flexShrink: 1, marginLeft: 'auto', textAlign: 'right' },
  groupsCommon: { textAlign: 'center' },
  chipsBox: { gap: spacing.sm },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  chip: {
    minHeight: sizes.touch,
    justifyContent: 'center',
    paddingHorizontal: spacing.lg,
    borderRadius: radii.pill,
    borderWidth: 1,
    borderColor: colors.primary,
  },
  feedback: { gap: spacing.md },
  answers: { flexDirection: 'row', gap: spacing.sm },
  answer: { flex: 1 },
  lines: { gap: spacing.xs },
});
