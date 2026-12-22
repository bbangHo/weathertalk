// SCR-03 동네 검색 (07 SCR-03, §2 규칙 4, 02 FR-NBR-07). 위치 거부 시 대체 경로.
import { useQuery } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import Ionicons from '@expo/vector-icons/Ionicons';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { api } from '@/api';
import { AppText, Button, ListGroup, ListRow, SectionState } from '@/components/ui';
import { getAppParams } from '@/config/appParams';
import { confirmNeighborhood } from '@/location/confirmNeighborhood';
import { requestLocationPermission } from '@/location/deviceLocation';
import { adoptNeighborhood, judgeCurrentNeighborhood } from '@/location/judgeCurrentNeighborhood';
import { clearLocationDeclined, recordLocationDeclined } from '@/location/prepromptHistory';
import { routes } from '@/navigation/routes';
import { queryKeys } from '@/query/queryKeys';
import { sessionStore } from '@/session/sessionStore';
import { colors, radii, spacing } from '@/theme';

import { searchNeighborhoods } from './api';
import { useInterestNeighborhoods } from './hooks';
import type { NeighborhoodSummary } from './types';
import { viewingStore } from './viewingStore';

export const SEARCH_DEBOUNCE_MS = 300;

function useDebounced(value: string, delayMs: number): string {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delayMs);
    return () => clearTimeout(timer);
  }, [value, delayMs]);
  return debounced;
}

/** 모달을 닫고 원래 탭으로. 모달이 아닌 경로(첫 실행 등)로 들어왔으면 홈으로 바꾼다. */
export function closeToTabs() {
  if (router.canDismiss()) {
    router.dismissAll();
  } else {
    router.replace(routes.home());
  }
}

export function NeighborhoodSearchScreen() {
  const params = useLocalSearchParams<{ fromOnboarding?: string }>();
  const fromOnboarding = params.fromOnboarding === '1';
  const [text, setText] = useState('');
  const keyword = useDebounced(text.trim(), SEARCH_DEBOUNCE_MS);
  const minLength = getAppParams().neighborhoodSearchMinLength;
  const searchable = keyword.length >= minLength;

  const search = useQuery({
    queryKey: queryKeys.neighborhood.search(keyword),
    queryFn: ({ signal }) => searchNeighborhoods(api, keyword, signal),
    enabled: searchable,
    staleTime: 5 * 60 * 1000,
  });

  const [selected, setSelected] = useState<NeighborhoodSummary | null>(null);
  // 첫 실행에서 고른 동네: 이미 보는 동네로 정했고 관심 동네 추가만 묻는 중
  const [onboardingPick, setOnboardingPick] = useState<NeighborhoodSummary | null>(null);

  const [locateMessage, setLocateMessage] = useState<string | null>(null);
  // 지금 위치로 찾기: 첫 실행 안내의 "위치로 내 동네 찾기"와 같은 순서(권한 → 기기 안 판정 → 확인 → 적용)
  const locate = async () => {
    setLocateMessage(null);
    const { permission } = await requestLocationPermission();
    if (permission !== 'granted') {
      await recordLocationDeclined().catch(() => undefined);
      setLocateMessage('위치를 켜지 않았어요. 동네 이름으로 찾아 주세요.');
      return;
    }
    await clearLocationDeclined().catch(() => undefined);
    const result = await judgeCurrentNeighborhood();
    if (result.status !== 'resolved') {
      setLocateMessage('지금 위치의 동네를 찾지 못했어요. 동네 이름으로 찾아 주세요.');
      return;
    }
    const { id, eupmyeondongName } = result.neighborhood;
    if (!(await confirmNeighborhood(`지금 위치는 ${eupmyeondongName}이에요`, '이 동네로 할까요?', '이 동네로 할게요'))) {
      return;
    }
    const member = sessionStore.getState().status === 'member' ? { api } : null;
    await adoptNeighborhood(viewingStore, id, member).catch(() => undefined);
    if (fromOnboarding) {
      router.replace(routes.home());
    } else {
      closeToTabs();
    }
  };

  const select = async (item: NeighborhoodSummary) => {
    if (fromOnboarding) {
      await viewingStore.setViewing(item.id);
      setOnboardingPick(item);
      return;
    }
    setSelected((prev) => (prev?.id === item.id ? null : item));
  };

  if (onboardingPick) {
    return <OnboardingAddPrompt neighborhood={onboardingPick} />;
  }

  return (
    <SafeAreaView style={styles.root} edges={['left', 'right', 'bottom']}>
      <View style={styles.inputBox}>
        <Ionicons name="search" size={20} color={colors.textSecondary} />
        <TextInput
          style={styles.input}
          value={text}
          onChangeText={setText}
          placeholder="동네 이름 (예: 역삼1동)"
          placeholderTextColor={colors.textDisabled}
          autoFocus
          autoCorrect={false}
          returnKeyType="search"
          accessibilityLabel="동네 이름 검색"
          testID="neighborhood-search-input"
        />
        {text ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="검색어 지우기"
            hitSlop={8}
            onPress={() => setText('')}
          >
            <Ionicons name="close" size={18} color={colors.textSecondary} />
          </Pressable>
        ) : null}
      </View>
      <AppText variant="caption" tone="secondary" style={styles.hint}>
        읍·면·동 이름으로 찾아요
      </AppText>
      <Pressable
        accessibilityRole="button"
        onPress={locate}
        style={({ pressed }) => [styles.locate, pressed && styles.locatePressed]}
        testID="search-locate"
      >
        <Ionicons name="navigate" size={18} color={colors.primaryText} />
        <AppText variant="button" style={styles.locateText}>
          지금 위치로 찾기
        </AppText>
      </Pressable>
      {locateMessage ? (
        <AppText variant="caption" tone="danger" accessibilityRole="alert">
          {locateMessage}
        </AppText>
      ) : null}
      {fromOnboarding ? (
        <AppText variant="caption" tone="secondary">
          고른 동네의 날씨를 볼 수 있어요. 체감 기록·글쓰기는 위치로 확인한 현재 동네에서만 할 수 있어요.
        </AppText>
      ) : null}
      {!searchable ? null : search.isPending ? (
        <ActivityIndicator color={colors.primary} />
      ) : search.isError ? (
        <SectionState status="failed" failedMessage="검색하지 못했어요" onRetry={() => search.refetch()} />
      ) : search.data.length === 0 ? (
        <SectionState
          status="empty"
          fill
          icon="search"
          emptyMessage="찾는 동네가 없어요. 읍면동 이름으로 검색해 보세요"
          emptyAction={<Button title="검색어 지우기" onPress={() => setText('')} />}
        />
      ) : (
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.list}>
          <ListGroup iconInset title={`검색 결과 ${search.data.length}`}>
            {search.data.map((item) => (
              <View key={item.id}>
                <ListRow
                  icon="location"
                  accent={selected?.id === item.id}
                  title={item.eupmyeondongName}
                  subtitle={`${item.sidoName} ${item.sigunguName}`}
                  onPress={() => select(item)}
                  testID={`search-result-${item.id}`}
                />
                {selected?.id === item.id ? <ResultActions neighborhood={item} /> : null}
              </View>
            ))}
          </ListGroup>
          <AppText variant="caption" tone="secondary" style={styles.hint}>
            {fromOnboarding
              ? '동네를 누르면 그 동네 날씨를 볼 수 있어요.'
              : '동네를 누르면 그 동네 날씨를 보거나 관심 동네로 더할 수 있어요.'}
          </AppText>
        </ScrollView>
      )}
    </SafeAreaView>
  );
}

function ResultActions({ neighborhood }: { neighborhood: NeighborhoodSummary }) {
  const interests = useInterestNeighborhoods();
  const [message, setMessage] = useState<string | null>(null);
  const list = interests.query.data ?? [];
  const already = list.some((item) => item.id === neighborhood.id);
  const full = !already && list.length >= interests.max;

  const view = async () => {
    await viewingStore.setViewing(neighborhood.id);
    closeToTabs();
  };
  const add = async () => {
    const result = await interests.actions.add(neighborhood);
    setMessage(result.ok ? '관심 동네에 추가했어요' : result.message);
  };

  return (
    <View style={styles.actions}>
      <Button title="이 동네 보기" onPress={view} testID="search-view" />
      <Button
        title={already ? '이미 관심 동네예요' : '관심 동네로 추가'}
        variant="secondary"
        onPress={add}
        disabled={already || full || interests.query.isPending}
        testID="search-add-interest"
      />
      {full ? (
        <AppText variant="caption" tone="secondary">{`관심 동네는 ${interests.max}개까지 추가할 수 있어요.`}</AppText>
      ) : null}
      {message ? <AppText variant="caption">{message}</AppText> : null}
    </View>
  );
}

/** 첫 실행에서 동네를 고른 직후: 보는 동네로 정했고, 관심 동네로 추가할지 묻는다(07 SCR-03, §2 규칙 4). */
function OnboardingAddPrompt({ neighborhood }: { neighborhood: NeighborhoodSummary }) {
  const interests = useInterestNeighborhoods();
  const [message, setMessage] = useState<string | null>(null);
  const goHome = () => router.replace(routes.home());
  const addAndGo = async () => {
    const result = await interests.actions.add(neighborhood);
    if (result.ok) {
      goHome();
    } else {
      setMessage(result.message);
    }
  };
  return (
    <SafeAreaView style={[styles.root, styles.prompt]} testID="onboarding-add-prompt">
      <AppText variant="heading">{`${neighborhood.eupmyeondongName} 날씨를 보여드릴게요`}</AppText>
      <AppText tone="secondary">관심 동네로 추가하면 동네 전환에서 바로 고를 수 있어요.</AppText>
      {message ? <AppText tone="danger">{message}</AppText> : null}
      <Button title="관심 동네로 추가" onPress={addAndGo} testID="onboarding-add-interest" />
      <Button title="추가하지 않고 보기" variant="secondary" onPress={goHome} testID="onboarding-skip-interest" />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background, padding: spacing.lg, gap: spacing.md },
  prompt: { justifyContent: 'center' },
  // A′: 테두리 없는 회색 검색칸 + 돋보기
  inputBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: colors.surfaceMuted,
    borderRadius: radii.md,
    paddingHorizontal: spacing.md,
  },
  input: { flex: 1, paddingVertical: spacing.md, fontSize: 16, color: colors.textPrimary },
  list: { paddingBottom: spacing.xl, gap: spacing.md },
  hint: { paddingHorizontal: spacing.sm },
  // 연파랑 판 버튼(보조 동작)
  locate: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    minHeight: 48,
    borderRadius: radii.md,
    backgroundColor: colors.primarySoft,
  },
  locatePressed: { opacity: 0.7 },
  locateText: { color: colors.primaryText },
  actions: { gap: spacing.sm, paddingHorizontal: spacing.lg, paddingBottom: spacing.lg },
});
