// 루트 스택: 하단 탭 + 어느 탭에서나 여는 모달 (07 §4, 규칙 1)
import { type ErrorBoundaryProps, Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { StyleSheet, View } from 'react-native';

import { AuthGate } from '@/auth/AuthGate';
import { AppText, Button } from '@/components/ui';
// 좋아요 보류 행동의 자동 적용 처리기를 앱 시작 때 등록한다(07 §3 규칙 4).
import '@/community/likes';
import { DemoBadge } from '@/demo/DemoBadge';
import { AppLifecycle } from '@/entry/AppLifecycle';
import { NeighborhoodSuggestion } from '@/neighborhood/NeighborhoodSuggestion';
import { stackScreenOptions } from '@/navigation/stackOptions';
import { AlertHost } from '@/platform/alert';
import { useWideLayout } from '@/platform/wideLayout';
import { AppProviders } from '@/providers/AppProviders';
import { colors, radii, spacing } from '@/theme';

// 세션 복원·기기 저장값 읽기가 끝날 때까지 스플래시를 유지한다(07 §2-9). 내리는 곳은 AppLifecycle.
SplashScreen.preventAutoHideAsync().catch(() => undefined);

// 넓은 화면(PC 웹): 탭 밖 화면(첫 실행·동네 검색·남기기 폼 등)은 가운데 열로 읽기 좋은 폭만 쓴다.
const wideScreenOptions = {
  ...stackScreenOptions,
  contentStyle: { ...stackScreenOptions.contentStyle, width: '100%', maxWidth: 720, alignSelf: 'center' },
} as const;

/** 작성 화면(글쓰기·체감 기록·현장 제보): 아래에서 올라오고 머리는 화면이 그린다 */
const ownHeaderModal = { presentation: 'modal', headerShown: false } as const;

/** 화면을 그리다 오류가 나면 흰 화면 대신 한국어 안내와 다시 시도를 보여 준다(expo-router 기본 화면은 영어). */
export function ErrorBoundary({ retry }: ErrorBoundaryProps) {
  return (
    <View style={styles.error} accessibilityRole="alert" testID="root-error">
      <AppText variant="heading">화면을 보여 주지 못했어요</AppText>
      <AppText tone="secondary">잠시 뒤 다시 시도해 주세요.</AppText>
      <Button title="다시 시도" onPress={retry} />
    </View>
  );
}

const styles = StyleSheet.create({
  error: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.md,
    padding: spacing.xl,
    backgroundColor: colors.background,
  },
});

export default function RootLayout() {
  const wide = useWideLayout();
  return (
    <AppProviders>
      <AppLifecycle />
      <AuthGate />
      <StatusBar style="dark" />
      <DemoBadge />
      <View style={{ flex: 1 }}>
        <Stack screenOptions={wide ? wideScreenOptions : stackScreenOptions}>
          <Stack.Screen name="(tabs)" options={{ headerShown: false, contentStyle: stackScreenOptions.contentStyle }} />
          <Stack.Screen
            name="neighborhood-switch"
            options={{
              presentation: 'formSheet',
              title: '동네 전환',
              sheetAllowedDetents: [0.5, 1],
              sheetCornerRadius: radii.xl,
              headerShown: false,
            }}
          />
          <Stack.Screen name="neighborhood-search" options={{ presentation: 'modal', title: '동네 찾기' }} />
          {/* 작성 화면 셋은 "닫기 · 제목 · 동작" 머리를 화면이 직접 그린다(ModalHeader) */}
          <Stack.Screen name="feeling-record" options={{ ...ownHeaderModal, title: '체감 기록' }} />
          <Stack.Screen name="field-report" options={{ ...ownHeaderModal, title: '현장 제보' }} />
          <Stack.Screen name="post-editor" options={{ ...ownHeaderModal, title: '글쓰기' }} />
          {/* A′: 가입은 보던 화면 위에 뜨는 시트. 시트 모양은 화면이 직접 그린다 */}
          <Stack.Screen
            name="signup"
            options={{
              presentation: 'transparentModal',
              headerShown: false,
              animation: 'fade',
              title: '가입',
              contentStyle: { backgroundColor: 'transparent' },
            }}
          />
          <Stack.Screen name="welcome" options={{ headerShown: false, gestureEnabled: false }} />
          <Stack.Screen name="preview" options={{ headerShown: false }} />
        </Stack>
      </View>
      <NeighborhoodSuggestion />
      <AlertHost />
    </AppProviders>
  );
}
