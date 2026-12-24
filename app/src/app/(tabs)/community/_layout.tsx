import { Stack } from 'expo-router';

import { useTabBarSpace } from '@/components/navigation/tabBar';
import { stackScreenOptions } from '@/navigation/stackOptions';

// 상세로 바로 들어와도 목록을 밑에 둔다
export const unstable_settings = { initialRouteName: 'index' };

export default function CommunityStackLayout() {
  // 떠 있는 탭바가 안쪽 화면(목록 끝·댓글 입력칸)을 가리지 않게 비운다. 첫 화면은 스스로 비우고 뒤로 지나가게 한다
  const paddingBottom = useTabBarSpace();
  return (
    <Stack
      screenOptions={{ ...stackScreenOptions, contentStyle: { ...stackScreenOptions.contentStyle, paddingBottom } }}
    >
      {/* A′ 탭 첫 화면: 큰 제목을 화면이 직접 그린다 */}
      <Stack.Screen name="index" options={{ title: '커뮤니티', headerShown: false, contentStyle: stackScreenOptions.contentStyle }} />
      <Stack.Screen name="[postId]" options={{ title: '게시글' }} />
    </Stack>
  );
}
