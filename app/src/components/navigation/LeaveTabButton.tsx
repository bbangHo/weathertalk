// 가운데 "남기기" 버튼: 화면이 아니라 선택 시트를 연다 (07 §4 표)
import Ionicons from '@expo/vector-icons/Ionicons';
import { router, type Href } from 'expo-router';
import { useState, type ComponentProps } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppText } from '@/components/ui';
import { useNeighborhoodDetail } from '@/neighborhood/hooks';
import { useViewingState } from '@/neighborhood/viewingStore';
import { useCloseOnBack } from '@/platform/useCloseOnBack';
import { routes } from '@/navigation/routes';
import { colors, radii, sizes, spacing, typography } from '@/theme';

import { TAB_ICON_SIZE, TAB_LABEL_MAX_SCALE, tabLabelStyle } from './tabBar';

type IconName = ComponentProps<typeof Ionicons>['name'];

type Choice = { label: string; description: string; icon: IconName; color: string; tint: string; href: Href };

// 시안처럼 항목마다 아이콘 색을 달리한다(체감 파랑 · 제보 주황 · 글 회색)
const CHOICES: readonly Choice[] = [
  {
    label: '체감 기록',
    description: '지금 느끼는 온도를 남겨요 · 10초',
    icon: 'thermometer-outline',
    color: colors.primary,
    tint: colors.primarySoft,
    href: routes.feelingRecord(),
  },
  {
    label: '현장 제보',
    description: '비·눈·미세먼지를 바로 알려요',
    icon: 'megaphone-outline',
    color: colors.warning,
    tint: colors.warningSoft,
    href: routes.fieldReport(),
  },
  {
    label: '동네 글쓰기',
    description: '이웃과 이야기를 나눠요',
    icon: 'create-outline',
    color: colors.textSecondary,
    tint: colors.background,
    href: routes.postEditor(),
  },
];

/** wide: 넓은 화면 사이드바용 파란 버튼. 선택 시트도 아래 시트 대신 가운데 창으로 연다. */
export function LeaveTabButton({ wide = false }: { wide?: boolean }) {
  const [open, setOpen] = useState(false);
  useCloseOnBack(open, () => setOpen(false));
  const insets = useSafeAreaInsets();
  const viewing = useViewingState();
  const currentName = useNeighborhoodDetail(viewing.current?.neighborhoodId ?? null).data?.eupmyeondongName ?? null;

  return (
    <>
      <Pressable
        testID="leave-tab-button"
        accessibilityRole="button"
        accessibilityLabel="남기기"
        onPress={() => setOpen(true)}
        style={wide ? styles.wideButton : styles.tabButton}
      >
        <Ionicons name="add" size={wide ? 20 : TAB_ICON_SIZE} color={wide ? colors.onPrimary : colors.textSecondary} />
        <Text
          style={wide ? styles.wideLabel : [tabLabelStyle, styles.tabLabel]}
          maxFontSizeMultiplier={wide ? undefined : TAB_LABEL_MAX_SCALE}
        >
          남기기
        </Text>
      </Pressable>

      <Modal visible={open} transparent animationType={wide ? 'fade' : 'slide'} onRequestClose={() => setOpen(false)}>
        <View style={[styles.modalRoot, wide && styles.modalRootWide]}>
          <Pressable style={styles.backdrop} accessibilityLabel="닫기" onPress={() => setOpen(false)} />
          <View
            style={[styles.sheet, wide ? styles.sheetWide : { paddingBottom: spacing.lg + insets.bottom }]}
            testID="leave-choice-sheet"
          >
            {wide ? null : <View style={styles.handle} />}
            <View style={styles.sheetHeader}>
              <AppText variant="title">무엇을 남길까요?</AppText>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="시트 닫기"
                hitSlop={8}
                onPress={() => setOpen(false)}
                style={styles.close}
              >
                <Ionicons name="close" size={20} color={colors.textSecondary} />
              </Pressable>
            </View>
            <AppText variant="caption" style={styles.where}>
              {currentName ? `${currentName}(내 동네)에 남아요` : '내 동네를 골라야 남길 수 있어요'}
            </AppText>
            <View style={styles.choices}>
              {CHOICES.map((choice, index) => (
                <Pressable
                  key={choice.label}
                  accessibilityRole="button"
                  style={({ pressed }) => [
                    styles.choice,
                    index > 0 && styles.choiceDivider,
                    pressed && styles.choicePressed,
                  ]}
                  onPress={() => {
                    setOpen(false);
                    router.push(choice.href);
                  }}
                >
                  <View style={[styles.choiceIcon, { backgroundColor: choice.tint }]}>
                    <Ionicons name={choice.icon} size={22} color={choice.color} />
                  </View>
                  <View style={styles.choiceText}>
                    <AppText variant="button">{choice.label}</AppText>
                    <AppText variant="caption" tone="secondary">
                      {choice.description}
                    </AppText>
                  </View>
                  <Ionicons name="chevron-forward" size={18} color={colors.textDisabled} />
                </Pressable>
              ))}
            </View>
          </View>
        </View>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  tabButton: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  tabLabel: { color: colors.textSecondary },
  wideButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
    height: sizes.touch,
    borderRadius: radii.md,
    backgroundColor: colors.primary,
  },
  wideLabel: { ...typography.button, color: colors.onPrimary },
  modalRoot: { flex: 1, justifyContent: 'flex-end' },
  modalRootWide: { justifyContent: 'center', alignItems: 'center' },
  backdrop: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, backgroundColor: colors.scrim },
  // A′ 시트: 회색 바탕 위 흰 묶음 목록, 위 모서리 28
  sheet: {
    backgroundColor: colors.background,
    borderTopLeftRadius: radii.xl,
    borderTopRightRadius: radii.xl,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.sm,
    gap: spacing.md,
  },
  sheetWide: { width: 440, borderRadius: radii.lg, paddingTop: spacing.lg, paddingBottom: spacing.lg },
  handle: {
    alignSelf: 'center',
    width: sizes.handle,
    height: 4,
    borderRadius: radii.pill,
    backgroundColor: colors.textDisabled,
    marginBottom: spacing.xs,
  },
  sheetHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: spacing.xs,
  },
  close: {
    width: 32,
    height: 32,
    borderRadius: radii.pill,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surfaceMuted,
  },
  choices: { backgroundColor: colors.surface, borderRadius: radii.lg, overflow: 'hidden' },
  choice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    padding: spacing.lg,
  },
  choiceDivider: { borderTopWidth: 1, borderTopColor: colors.border },
  choicePressed: { backgroundColor: colors.background },
  choiceIcon: {
    width: 40,
    height: 40,
    borderRadius: radii.md,
    backgroundColor: colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  choiceText: { flex: 1, gap: spacing.xs },
  where: { color: colors.primaryText, marginTop: -spacing.sm },
});
