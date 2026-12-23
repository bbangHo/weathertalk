// SCR-01 7번 동네 인기글 (07 SCR-01 빈 상태: 0건이면 "아직 이 동네 글이 없어요" + 글쓰기(현재 동네일 때만), 가짜 카드 없음)
// 고르는 기준은 community(BR-COM-13)이고 앱은 받은 순서 그대로 home.popular-posts-count장까지 보여준다.
import { router } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';

import { AppText, Button, SectionState } from '@/components/ui';
import { useVisiblePosts } from '@/community/blocks';
import { PostCard } from '@/community/components/PostParts';
import { FEED_EMPTY } from '@/community/FeedScreen';
import { useLikeAction } from '@/community/likes';
import { getAppParams } from '@/config/appParams';
import type { ViewingKind } from '@/neighborhood/viewingStore';
import { routes } from '@/navigation/routes';
import { useRestoredAction } from '@/pending/pendingAction';
import { colors, radii, sensitivityColors, spacing } from '@/theme';

import { uiStatus } from '../hourly';
import type { HomeView } from '../types';

export function PopularPostsSection({
  home,
  viewingKind,
  onRetry,
}: {
  home: HomeView;
  viewingKind: ViewingKind;
  onRetry: () => void;
}) {
  const likes = useLikeAction('/');
  useRestoredAction('like', ({ notice }) => likes.setNotice(notice));
  const section = home.popularPosts;
  const visible = useVisiblePosts(section.data ?? []);
  const posts = visible.slice(0, getAppParams().homePopularPostsCount);
  const status = uiStatus(section) === 'failed' ? 'failed' : posts.length === 0 ? 'empty' : 'ok';
  const isCurrent = viewingKind === 'current';

  return (
    // C+: 카드 없이 하늘 바탕 위에 아바타 점 + 말풍선으로 놓는다
    <View style={styles.section} testID="section-popular-posts">
      <View style={styles.titleRow}>
        <AppText variant="heading">동네 인기글</AppText>
        {status === 'ok' ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="동네 인기글 더 보기"
            onPress={() => router.navigate(routes.community())}
            style={styles.moreButton}
            testID="popular-more"
          >
            <AppText variant="caption" tone="secondary" style={styles.more}>
              더 보기 ›
            </AppText>
          </Pressable>
        ) : null}
      </View>
      <SectionState
        status={status}
        emptyMessage={FEED_EMPTY}
        emptyAction={
          isCurrent ? (
            <Button title="첫 글 쓰기" onPress={() => router.push(routes.postEditor())} testID="popular-write" />
          ) : (
            <Button title="동네 바꾸기" variant="secondary" onPress={() => router.push(routes.neighborhoodSwitch())} />
          )
        }
        icon="chatbubble-ellipses-outline"
        onRetry={onRetry}
      >
        <View style={styles.list}>
          {posts.map((post) => (
            <View key={post.postId} style={styles.bubbleRow}>
              <View
                style={[styles.avatar, { backgroundColor: sensitivityColors[post.author.temperatureSensitivity] }]}
              />
              <PostCard
                post={post}
                bubble
                onOpen={() => router.push(routes.postDetail(post.postId))}
                onLike={() => likes.toggle(post)}
                likePending={likes.isPending(post.postId)}
              />
            </View>
          ))}
          {likes.notice ? (
            <AppText tone="danger" accessibilityRole="alert">
              {likes.notice}
            </AppText>
          ) : null}
        </View>
      </SectionState>
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: spacing.sm, paddingTop: spacing.sm },
  titleRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: spacing.xs,
  },
  more: { fontWeight: '700' },
  moreButton: { minHeight: 44, minWidth: 44, justifyContent: 'center', alignItems: 'flex-end' },
  list: { gap: spacing.sm },
  bubbleRow: { flexDirection: 'row', alignItems: 'flex-end', gap: spacing.sm },
  avatar: { width: 32, height: 32, borderRadius: radii.pill, backgroundColor: colors.surfaceMuted },
});
