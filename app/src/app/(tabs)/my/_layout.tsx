import { Stack } from 'expo-router';

import { useTabBarSpace } from '@/components/navigation/tabBar';
import { stackScreenOptions } from '@/navigation/stackOptions';

export default function MyStackLayout() {
  // 떠 있는 탭바가 안쪽 화면(목록 끝·댓글 입력칸)을 가리지 않게 비운다. 첫 화면은 스스로 비우고 뒤로 지나가게 한다
  const paddingBottom = useTabBarSpace();
  return (
    <Stack
      screenOptions={{ ...stackScreenOptions, contentStyle: { ...stackScreenOptions.contentStyle, paddingBottom } }}
    >
      {/* A′ 탭 첫 화면: 큰 제목을 화면이 직접 그린다 */}
      <Stack.Screen name="index" options={{ title: '마이', headerShown: false, contentStyle: stackScreenOptions.contentStyle }} />
      <Stack.Screen name="notifications" options={{ title: '알림' }} />
      <Stack.Screen name="interest-neighborhoods" options={{ title: '관심 동네' }} />
      <Stack.Screen name="blocks" options={{ title: '차단한 이웃' }} />
      <Stack.Screen name="posts" options={{ title: '내가 쓴 글' }} />
      <Stack.Screen name="feeling-records" options={{ title: '내 체감 기록' }} />
    </Stack>
  );
}
