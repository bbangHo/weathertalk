// SCR-12 첫 실행 안내 (07 SCR-12, §2 흐름). 한 장: 서비스 소개 + 동네 고르기 / 지금 위치 날씨 보기.
import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { type ComponentProps, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AppText, Button, SkyBackground } from '@/components/ui';
import { LOCATION_VIEW_HINT, LOCATION_VIEW_TITLE, viewCurrentLocation } from '@/location/viewLocation';
import { viewingStore } from '@/neighborhood/viewingStore';
import { routes } from '@/navigation/routes';
import { BUBBLE_TAIL_RADIUS, colors, radii, shadows, sizes, spacing } from '@/theme';

export function WelcomeScreen() {
  const [message, setMessage] = useState<string | null>(null);

  // 어느 쪽을 고르든 첫 실행 완료를 남긴다 — 권한 창에서 앱이 꺼져도 다시 묻지 않게 먼저 저장한다.
  const pick = async () => {
    await viewingStore.completeOnboarding();
    router.replace(routes.neighborhoodSearch({ fromOnboarding: true }));
  };

  const useLocation = async () => {
    setMessage(null);
    const failure = await viewCurrentLocation();
    if (failure) {
      setMessage(failure);
      return;
    }
    await viewingStore.completeOnboarding();
    router.replace(routes.home());
  };

  return (
    <View style={styles.root}>
      <SkyBackground />
      <SafeAreaView style={styles.safe}>
        <ScrollView contentContainerStyle={styles.body}>
          {/* 장식 그림: 해 + 말풍선(앱이 보여 주는 모습의 예) */}
          <View style={styles.art} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
            <Ionicons name="sunny" size={56} color={colors.weatherSun} />
            <View style={styles.artBubble}>
              <Ionicons name="people-outline" size={16} color={colors.primaryText} />
              <AppText variant="captionStrong" style={styles.artText}>
                나 같은 사람은 조금 추워요
              </AppText>
            </View>
          </View>
          <AppText variant="largeTitle">{'우리 동네 사람들은\n지금 날씨를 어떻게\n느낄까요?'}</AppText>
          <AppText tone="secondary">
            동네 날씨와 함께, 나처럼 더위·추위를 타는 이웃이 지금 어떻게 느끼는지 보여 드려요.
          </AppText>
          <View style={styles.features}>
            {FEATURES.map((feature, index) => (
              <View key={feature.title} style={[styles.feature, index > 0 && styles.featureDivider]}>
                <View style={[styles.featureIcon, { backgroundColor: feature.tint }]}>
                  <Ionicons name={feature.icon} size={20} color={feature.color} />
                </View>
                <View style={styles.featureText}>
                  <AppText variant="button">{feature.title}</AppText>
                  <AppText variant="caption" tone="secondary">
                    {feature.description}
                  </AppText>
                </View>
              </View>
            ))}
          </View>
        </ScrollView>
        <View style={styles.actions}>
          {message ? (
            <AppText variant="caption" tone="danger" accessibilityRole="alert" style={styles.center}>
              {message}
            </AppText>
          ) : null}
          <Button title="동네 이름으로 고르기" onPress={pick} testID="welcome-later" />
          <Button title={LOCATION_VIEW_TITLE} variant="secondary" onPress={useLocation} testID="welcome-use-location" />
          <AppText variant="caption" tone="secondary" style={styles.center}>
            {LOCATION_VIEW_HINT}
          </AppText>
        </View>
      </SafeAreaView>
    </View>
  );
}

type Feature = {
  icon: ComponentProps<typeof Ionicons>['name'];
  color: string;
  tint: string;
  title: string;
  description: string;
};

const FEATURES: Feature[] = [
  {
    icon: 'people-outline',
    color: colors.primary,
    tint: colors.primarySoft,
    title: '나 같은 사람의 체감',
    description: '더위·추위를 타는 정도별로 보여 줘요',
  },
  {
    icon: 'umbrella-outline',
    color: colors.warning,
    tint: colors.warningSoft,
    title: '예보 vs 주민',
    description: '예보와 다르게 느끼면 바로 알려 줘요',
  },
  {
    icon: 'chatbubble-ellipses-outline',
    color: colors.textSecondary,
    tint: colors.background,
    title: '동네 이야기',
    description: '지금 동네 날씨를 이웃과 나눠요',
  },
];

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  safe: { flex: 1, paddingHorizontal: spacing.xl, paddingBottom: spacing.lg },
  body: { gap: spacing.md, paddingTop: spacing.xxl, paddingBottom: spacing.lg },
  art: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, marginBottom: spacing.md },
  artBubble: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.md,
    borderRadius: radii.bubble,
    borderBottomLeftRadius: BUBBLE_TAIL_RADIUS,
    backgroundColor: colors.glass,
    ...shadows.card,
  },
  // 하늘 그라데이션 위 파랑 글자는 primaryText(4.5:1)
  artText: { color: colors.primaryText },
  features: {
    backgroundColor: colors.glass,
    borderWidth: 1,
    borderColor: colors.glassEdge,
    borderRadius: radii.lg,
    paddingHorizontal: spacing.lg,
    marginTop: spacing.sm,
    ...shadows.card,
  },
  feature: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: spacing.md },
  featureDivider: { borderTopWidth: 1, borderTopColor: colors.border },
  featureIcon: {
    width: sizes.avatar,
    height: sizes.avatar,
    borderRadius: radii.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  featureText: { flex: 1, gap: 2 },
  actions: { gap: spacing.sm },
  center: { textAlign: 'center' },
});
