import { Stack } from 'expo-router';

import { stackScreenOptions } from '@/navigation/stackOptions';

export default function CommunityStackLayout() {
  return (
    <Stack screenOptions={stackScreenOptions}>
      {/* A′ 탭 첫 화면: 큰 제목을 화면이 직접 그린다 */}
      <Stack.Screen name="index" options={{ title: '커뮤니티', headerShown: false }} />
      <Stack.Screen name="[postId]" options={{ title: '게시글' }} />
    </Stack>
  );
}
