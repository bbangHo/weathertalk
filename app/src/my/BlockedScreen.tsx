// 차단한 이웃 목록과 해제
import { useQueryClient } from '@tanstack/react-query';
import { ActivityIndicator, ScrollView, StyleSheet, View } from 'react-native';

import { api } from '@/api';
import { AppText, Button, SectionState } from '@/components/ui';
import { unblock } from '@/community/api';
import { useBlocks } from '@/community/blocks';
import { invalidatePostLists } from '@/community/postCache';
import { Alert } from '@/platform/alert';
import { queryKeys } from '@/query/queryKeys';
import { colors, radii, spacing } from '@/theme';

export function BlockedScreen() {
  const queryClient = useQueryClient();
  const blocks = useBlocks();
  if (blocks.isLoading) {
    return <ActivityIndicator style={styles.loading} color={colors.primary} />;
  }
  if (blocks.isError) {
    return <SectionState status="failed" failedMessage="목록을 불러오지 못했어요" onRetry={() => blocks.refetch()} />;
  }
  const items = blocks.data?.items ?? [];

  const release = async (blockId: string) => {
    try {
      await unblock(api, blockId);
      await queryClient.invalidateQueries({ queryKey: queryKeys.me.blocks() });
      await invalidatePostLists(queryClient);
    } catch {
      Alert.alert('해제하지 못했어요. 다시 시도해 주세요.', undefined, [{ text: '확인' }]);
    }
  };

  return (
    <ScrollView style={styles.root} contentContainerStyle={styles.content}>
      {items.length === 0 ? <AppText tone="secondary">차단한 이웃이 없어요</AppText> : null}
      {items.map((item) => (
        <View key={item.blockId} style={styles.row}>
          <AppText variant="button">{item.nickname}</AppText>
          <Button title="해제" variant="secondary" onPress={() => release(item.blockId)} testID={`unblock-${item.blockId}`} />
        </View>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  content: { padding: spacing.lg, gap: spacing.sm },
  loading: { marginTop: spacing.xl },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: colors.surface,
    borderRadius: radii.lg,
    padding: spacing.card,
  },
});
