// 게시글 표시 조각 (07 SCR-06 카드 항목, SCR-07, SCR-13). 이미지 캐시 키는 imageId(사전 서명 주소는 조회마다 바뀜, owner-todos §6).
import Ionicons from '@expo/vector-icons/Ionicons';
import { Image } from 'expo-image';
import { Pressable, StyleSheet, View } from 'react-native';

import { AppText } from '@/components/ui';
import { createTagLabeler, useFeelingTags } from '@/feeling/labels';
import { BUBBLE_TAIL_RADIUS, colors, radii, shadows, sizes, spacing } from '@/theme';

import { kstDateTimeText, relativeTimeText, sensitivityText } from '../format';
import type { AttachedFeelingRecord, PostImage, PostSummary } from '../types';

export function PostImageView({
  image,
  size,
  onPress,
  testID,
}: {
  image: PostImage;
  size: number | 'full';
  onPress?: () => void;
  testID?: string;
}) {
  const style =
    size === 'full'
      ? { width: '100%' as const, aspectRatio: image.width && image.height ? image.width / image.height : 1 }
      : { width: size, height: size };
  const content = image.url ? (
    <Image
      source={{ uri: image.url, cacheKey: image.imageId }}
      recyclingKey={image.imageId}
      style={[styles.image, style]}
      contentFit={size === 'full' ? 'contain' : 'cover'}
      accessibilityLabel="게시글 사진"
    />
  ) : (
    <View style={[styles.image, styles.noImage, style]}>
      <AppText variant="caption" tone="secondary">
        사진을 불러올 수 없어요
      </AppText>
    </View>
  );
  if (!onPress) {
    return <View testID={testID}>{content}</View>;
  }
  return (
    <Pressable accessibilityRole="imagebutton" accessibilityLabel="사진 크게 보기" onPress={onPress} testID={testID}>
      {content}
    </Pressable>
  );
}

export function AttachedFeelingView({ record }: { record: AttachedFeelingRecord }) {
  const tags = useFeelingTags();
  const label = createTagLabeler(tags.data);
  const parts = [label(record.temperature), label(record.humidity), label(record.wind)].filter(Boolean);
  return (
    <View style={styles.feeling} testID="attached-feeling">
      <Ionicons name="thermometer-outline" size={18} color={colors.primaryText} />
      <View style={styles.feelingText}>
        <AppText variant="caption" tone="secondary">
          {`체감 기록 · ${sensitivityText(record.temperatureSensitivity)} · ${kstDateTimeText(record.recordedAt)}`}
        </AppText>
        <AppText variant="bodyStrong" style={styles.feelingParts}>{parts.join(' · ')}</AppText>
      </View>
    </View>
  );
}

export function LikeButton({
  post,
  pending,
  onPress,
  icon = false,
}: {
  post: PostSummary;
  pending: boolean;
  onPress: () => void;
  /** A′ 하트 아이콘으로 그릴지(피드·상세). 홈 말풍선은 글자 하트 */
  icon?: boolean;
}) {
  const liked = post.likedByViewer === true;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={liked ? '도움 됐어요 취소' : '도움 됐어요'}
      accessibilityState={{ selected: liked, disabled: pending || post.mine === true }}
      disabled={pending}
      onPress={onPress}
      // 글자 높이 24 + 위아래 12 = 터치 영역 48
      hitSlop={12}
      style={styles.like}
      testID={`like-${post.postId}`}
    >
      {icon ? (
        <Ionicons
          name={liked ? 'heart' : 'heart-outline'}
          size={20}
          color={liked ? colors.danger : colors.textSecondary}
        />
      ) : (
        <AppText tone={liked ? 'danger' : 'secondary'}>{liked ? '♥' : '♡'}</AppText>
      )}
      <AppText variant="caption" tone="secondary">
        도움 됐어요
      </AppText>
      <AppText variant="caption" tone="secondary" testID={`like-count-${post.postId}`}>
        {String(post.likeCount)}
      </AppText>
    </Pressable>
  );
}

export function AuthorLine({ post, avatar = false }: { post: PostSummary; avatar?: boolean }) {
  if (avatar) {
    return (
      <View style={styles.authorRow}>
        <View style={styles.avatar}>
          <Ionicons name="person-outline" size={18} color={colors.textSecondary} />
        </View>
        <View style={styles.authorText}>
          <AppText variant="button">{post.author.nickname}</AppText>
          <View style={styles.authorLine}>
            <AppText variant="caption" tone="secondary">
              {sensitivityText(post.author.temperatureSensitivity)}
            </AppText>
            <AppText variant="caption" tone="secondary">
              {`· ${relativeTimeText(post.createdAt)}${post.edited ? ' · 수정됨' : ''}`}
            </AppText>
          </View>
        </View>
      </View>
    );
  }
  return (
    <View style={styles.authorLine}>
      <AppText variant="button">{post.author.nickname}</AppText>
      <AppText variant="caption" tone="secondary">
        {sensitivityText(post.author.temperatureSensitivity)}
      </AppText>
      <AppText variant="caption" tone="secondary">
        {`· ${relativeTimeText(post.createdAt)}${post.edited ? ' · 수정됨' : ''}`}
      </AppText>
    </View>
  );
}

/** 피드·홈 인기글 카드: 본문 미리보기, 이미지 미리보기, 첨부 체감 기록, 좋아요·댓글 수 */
export function PostCard({
  post,
  onOpen,
  onLike,
  likePending,
  showNeighborhood = false,
  bubble = false,
}: {
  post: PostSummary;
  onOpen: () => void;
  onLike?: () => void;
  likePending?: boolean;
  showNeighborhood?: boolean;
  /** 말풍선 모양(홈 인기글): 왼쪽 아래 모서리만 좁힌다 */
  bubble?: boolean;
}) {
  return (
    <View style={[styles.card, bubble && styles.bubble]} testID={`post-card-${post.postId}`}>
      <Pressable
        accessibilityRole="button"
        onPress={onOpen}
        style={styles.cardBody}
        testID={`open-post-${post.postId}`}
      >
        {showNeighborhood ? (
          <AppText variant="caption" tone="secondary">
            {post.neighborhood.shortName}
          </AppText>
        ) : null}
        <AuthorLine post={post} avatar={!bubble} />
        <AppText numberOfLines={3}>{post.body}</AppText>
        {post.images.length > 0 ? (
          <View style={styles.thumbs}>
            {post.images.slice(0, 3).map((image) => (
              <PostImageView key={image.imageId} image={image} size={72} />
            ))}
            {post.images.length > 3 ? (
              <AppText variant="caption" tone="secondary">{`+${post.images.length - 3}`}</AppText>
            ) : null}
          </View>
        ) : null}
        {post.attachedFeelingRecord ? <AttachedFeelingView record={post.attachedFeelingRecord} /> : null}
      </Pressable>
      <View style={styles.counts}>
        {onLike ? (
          <LikeButton post={post} pending={Boolean(likePending)} onPress={onLike} icon={!bubble} />
        ) : (
          <AppText variant="caption" tone="secondary">{`♡ ${post.likeCount}`}</AppText>
        )}
        {bubble ? (
          <AppText variant="caption" tone="secondary" testID={`comment-count-${post.postId}`}>
            {`댓글 ${post.commentCount}`}
          </AppText>
        ) : (
          <View style={styles.like} accessible accessibilityLabel={`댓글 ${post.commentCount}`}>
            <Ionicons name="chatbubble-ellipses-outline" size={20} color={colors.textSecondary} />
            <AppText variant="caption" tone="secondary" testID={`comment-count-${post.postId}`}>
              {String(post.commentCount)}
            </AppText>
          </View>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  // A′ 글 카드: 흰 판, 모서리 24, 안쪽 20
  card: {
    backgroundColor: colors.surface,
    borderRadius: radii.lg,
    padding: spacing.card,
    gap: spacing.md,
  },
  // 홈 인기글 말풍선(시안 A′): 흰 판, 꼬리(왼쪽 아래)만 좁은 모서리
  bubble: {
    flex: 1,
    borderRadius: radii.bubble,
    borderBottomLeftRadius: BUBBLE_TAIL_RADIUS,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.lg,
    gap: spacing.xs,
    ...shadows.card,
  },
  cardBody: { gap: spacing.sm },
  authorLine: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: spacing.xs },
  thumbs: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  image: { borderRadius: radii.sm, backgroundColor: colors.disabledBackground },
  noImage: { alignItems: 'center', justifyContent: 'center', padding: spacing.xs },
  authorRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  avatar: {
    width: sizes.avatar,
    height: sizes.avatar,
    borderRadius: radii.pill,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.background,
  },
  authorText: { flex: 1 },
  // A′ 첨부 체감: 연파랑 판에 파랑 글자
  feeling: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: colors.primarySoft,
    borderRadius: radii.md,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.md,
  },
  feelingText: { flex: 1 },
  feelingParts: { color: colors.primaryText },
  counts: { flexDirection: 'row', alignItems: 'center', gap: spacing.lg },
  like: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
});
