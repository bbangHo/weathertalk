// 마이페이지·SCR-13·SCR-14 공용 표시 조각. 패턴 산출은 feeling이 하고 앱은 받은 값을 보여주기만 한다(07 SCR-14).
import Ionicons from '@expo/vector-icons/Ionicons';
import { Pressable, StyleSheet, View } from 'react-native';

import { AppText } from '@/components/ui';
import { kstDateTimeText, relativeTimeText } from '@/community/format';
import type { PostSummary } from '@/community/types';
import { createTagLabeler, useFeelingTags } from '@/feeling/labels';
import type { FeelingRecordSource, TemperatureTagName } from '@/feeling/types';
import { colors, radii, sizes, spacing } from '@/theme';

import type { MyFeelingPattern, MyFeelingRecordItem } from './api';

const SOURCE_LABEL: Record<FeelingRecordSource, string> = {
  DIRECT: '직접 기록',
  FEEDBACK: '피드백',
  DIRECT_WITH_FEEDBACK: '직접 기록(피드백 반영)',
};

const TEMPERATURE_ORDER: TemperatureTagName[] = [
  'VERY_COLD',
  'COLD',
  'SLIGHTLY_COLD',
  'JUST_RIGHT',
  'SLIGHTLY_HOT',
  'HOT',
  'VERY_HOT',
];

export function FeelingRecordRow({ record }: { record: MyFeelingRecordItem }) {
  const tags = useFeelingTags();
  const label = createTagLabeler(tags.data);
  const parts = [label(record.temperatureTag), label(record.humidityTag), label(record.windTag)].filter(Boolean);
  return (
    <View style={[styles.row, styles.recordRow]} testID={`feeling-record-${record.id.value}`}>
      <View style={styles.iconTile}>
        <Ionicons name="thermometer-outline" size={20} color={colors.primary} />
      </View>
      <View style={styles.recordText}>
        <AppText>{parts.join(' · ')}</AppText>
        <AppText variant="caption" tone="secondary">
          {`${kstDateTimeText(record.recordedAt)} · ${record.neighborhoodName ?? '알 수 없는 동네'} · ${SOURCE_LABEL[record.source] ?? record.source}`}
        </AppText>
      </View>
    </View>
  );
}

export function FeelingPatternView({ pattern }: { pattern: MyFeelingPattern }) {
  const tags = useFeelingTags();
  const label = createTagLabeler(tags.data);
  const distribution = TEMPERATURE_ORDER.map((tag) => ({
    tag,
    count: pattern.temperatureDistribution?.[tag] ?? 0,
  })).filter((item) => item.count > 0);
  return (
    <View style={styles.pattern} testID="feeling-pattern">
      <AppText variant="caption" tone="secondary">{`최근 30일 기록 ${pattern.recordCount}건`}</AppText>
      {pattern.tendencyPhrase ? (
        <AppText variant="heading" testID="feeling-tendency">
          {pattern.tendencyPhrase}
        </AppText>
      ) : null}
      {distribution.length > 0 ? (
        <AppText variant="caption" tone="secondary">
          {distribution.map((item) => `${label(item.tag)} ${item.count}`).join(' · ')}
        </AppText>
      ) : null}
    </View>
  );
}

/** 내가 쓴 글 카드(SCR-13): 동네 이름, 작성 시각, 본문 미리보기, 좋아요·댓글 수 */
export function MyPostRow({ post, onOpen, card = false }: { post: PostSummary; onOpen: () => void; card?: boolean }) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onOpen}
      style={card ? styles.postCard : styles.row}
      testID={`my-post-${post.postId}`}
    >
      <AppText variant="caption" tone="secondary">
        {`${post.neighborhood.shortName} · ${relativeTimeText(post.createdAt)}`}
      </AppText>
      <AppText numberOfLines={2}>{post.body}</AppText>
      <AppText variant="caption" tone="secondary">{`♡ ${post.likeCount} · 댓글 ${post.commentCount}`}</AppText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    gap: 2,
    paddingVertical: spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  recordRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  recordText: { flex: 1, gap: 2 },
  iconTile: {
    width: sizes.avatar,
    height: sizes.avatar,
    borderRadius: radii.md,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.primarySoft,
  },
  // A′ 내 글 화면의 글 카드(흰 판, 모서리 24 · 안쪽 20)
  postCard: { gap: spacing.sm, padding: spacing.card, borderRadius: radii.lg, backgroundColor: colors.surface },
  pattern: {
    gap: spacing.xs,
    padding: spacing.card,
    borderRadius: radii.lg,
    backgroundColor: colors.surface,
  },
});
