// SCR-12 첫 실행 안내 (07 SCR-12, §2 흐름·규칙 2·3·5). 한 장: 서비스 소개 + 위치 사용 이유.
import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { api } from '@/api';
import { AppText, Button, SkyBackground } from '@/components/ui';
import { confirmNeighborhood } from '@/location/confirmNeighborhood';
import { requestLocationPermission } from '@/location/deviceLocation';
import { adoptNeighborhood, judgeCurrentNeighborhood } from '@/location/judgeCurrentNeighborhood';
import { clearLocationDeclined, recordLocationDeclined } from '@/location/prepromptHistory';
import { viewingStore } from '@/neighborhood/viewingStore';
import { routes } from '@/navigation/routes';
import { sessionStore } from '@/session/sessionStore';
import { colors, radii, shadows, spacing } from '@/theme';

export function WelcomeScreen() {
  const goSearch = () => router.replace(routes.neighborhoodSearch({ fromOnboarding: true }));

  const chooseLocation = async () => {
    // 어느 쪽을 고르든 첫 실행 완료를 남긴다 — 권한 창에서 앱이 꺼져도 다시 묻지 않게 먼저 저장한다.
    await viewingStore.completeOnboarding();
    const { permission } = await requestLocationPermission();
    if (permission !== 'granted') {
      await recordLocationDeclined().catch(() => undefined);
      goSearch();
      return;
    }
    await clearLocationDeclined().catch(() => undefined);
    const result = await judgeCurrentNeighborhood();
    if (result.status !== 'resolved') {
      goSearch();
      return;
    }
    // 판정 결과는 한 번 보여 주고 확인을 받은 뒤에 적용한다(ADR 0009).
    const { id, eupmyeondongName } = result.neighborhood;
    if (
      !(await confirmNeighborhood(`지금 위치는 ${eupmyeondongName}이에요`, '이 동네로 할까요?', '이 동네로 할게요'))
    ) {
      goSearch();
      return;
    }
    const member = sessionStore.getState().status === 'member' ? { api } : null;
    // 서버 현재 동네 반영이 실패해도 기기에는 반영됐으니 홈으로 간다(다음 쓰기 때 서버도 맞춰진다).
    await adoptNeighborhood(viewingStore, id, member).catch(() => undefined);
    router.replace(routes.home());
  };

  const later = async () => {
    await viewingStore.completeOnboarding();
    await recordLocationDeclined().catch(() => undefined);
    goSearch();
  };

  return (
    <View style={styles.root}>
      <SkyBackground />
      <SafeAreaView style={styles.safe}>
        <View style={styles.body}>
          <Ionicons name="sunny" size={56} color={colors.weatherSun} />
          <AppText variant="caption" style={styles.brand}>
            날씨톡톡
          </AppText>
          <AppText variant="largeTitle">나만의 체감 날씨</AppText>
          <AppText tone="secondary">
            오늘 날씨가 나에게는 어떻게 느껴질지, 나처럼 더위·추위를 타는 사람들의 기록으로 보여드려요.
          </AppText>
          <View style={styles.notice}>
            <View style={styles.noticeIcon}>
              <Ionicons name="location" size={20} color={colors.primary} />
            </View>
            <View style={styles.noticeText}>
              <AppText variant="button">위치는 동네 판정에만 쓰고 저장하지 않아요</AppText>
              <AppText variant="caption" tone="secondary">
                지금 있는 동네를 찾은 뒤 위치 정보는 바로 버려요. 위치 없이 동네를 직접 골라도 돼요.
              </AppText>
            </View>
          </View>
        </View>
        <View style={styles.actions}>
          <Button title="위치 사용하기" onPress={chooseLocation} testID="welcome-use-location" />
          <Button title="나중에 (동네 직접 고르기)" variant="secondary" onPress={later} testID="welcome-later" />
        </View>
      </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  safe: { flex: 1, padding: spacing.xl, justifyContent: 'space-between' },
  body: { gap: spacing.md, marginTop: spacing.xxl },
  // 하늘 그라데이션 위 파랑 글자는 primaryText(4.5:1)
  brand: { color: colors.primaryText, fontWeight: '700', marginTop: spacing.lg },
  notice: {
    flexDirection: 'row',
    gap: spacing.md,
    backgroundColor: colors.glass,
    borderWidth: 1,
    borderColor: colors.glassEdge,
    borderRadius: radii.lg,
    padding: spacing.card,
    marginTop: spacing.sm,
    ...shadows.card,
  },
  noticeIcon: {
    width: 36,
    height: 36,
    borderRadius: radii.md,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.primarySoft,
  },
  noticeText: { flex: 1, gap: spacing.xs },
  actions: { gap: spacing.sm },
});
