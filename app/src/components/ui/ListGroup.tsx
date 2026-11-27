// A′ 묶음 목록(iOS 설정 목록 모양): 회색 바탕 위 흰 판, 위에 작은 회색 제목, 줄 구분선은 아이콘 오른쪽부터.
import Ionicons from '@expo/vector-icons/Ionicons';
import { Children, type ComponentProps, Fragment, isValidElement, type ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { colors, radii, spacing } from '@/theme';

import { AppText } from './AppText';

type IconName = ComponentProps<typeof Ionicons>['name'];

export function ListGroup({
  title,
  children,
  testID,
  iconInset = false,
}: {
  title?: string;
  children: ReactNode;
  testID?: string;
  /** 줄을 View 등으로 감싸 아이콘 여부를 알 수 없을 때 구분선을 아이콘 오른쪽부터 그린다 */
  iconInset?: boolean;
}) {
  const rows = Children.toArray(children).filter(isValidElement);
  return (
    <View style={styles.section} testID={testID}>
      {title ? (
        <AppText variant="caption" tone="secondary" style={styles.title}>
          {title}
        </AppText>
      ) : null}
      <View style={styles.group}>
        {rows.map((row, index) => (
          <Fragment key={row.key ?? index}>
            {index > 0 ? (
              <View
                style={[
                  styles.separator,
                  iconInset || (row.props as { icon?: unknown }).icon ? styles.separatorIcon : null,
                ]}
              />
            ) : null}
            {row}
          </Fragment>
        ))}
      </View>
    </View>
  );
}

export type ListRowProps = {
  title: string;
  subtitle?: string;
  icon?: IconName;
  /** 강조 아이콘(파란 칸)인지. 기본은 회색 칸 */
  accent?: boolean;
  /** 오른쪽 끝 내용(숫자·스위치·버튼). 없고 onPress가 있으면 › */
  right?: ReactNode;
  onPress?: () => void;
  testID?: string;
  accessibilityLabel?: string;
};

export function ListRow({ title, subtitle, icon, accent, right, onPress, testID, accessibilityLabel }: ListRowProps) {
  const content = (
    <>
      {icon ? (
        <View style={[styles.iconTile, accent && styles.iconTileAccent]}>
          <Ionicons name={icon} size={20} color={accent ? colors.primary : colors.textSecondary} />
        </View>
      ) : null}
      <View style={styles.text}>
        <AppText>{title}</AppText>
        {subtitle ? (
          <AppText variant="caption" tone="secondary">
            {subtitle}
          </AppText>
        ) : null}
      </View>
      {right}
      {onPress && right === undefined ? (
        <Ionicons name="chevron-forward" size={18} color={colors.textDisabled} />
      ) : null}
    </>
  );
  if (!onPress) {
    return (
      <View style={styles.row} testID={testID}>
        {content}
      </View>
    );
  }
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      onPress={onPress}
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}
      testID={testID}
    >
      {content}
    </Pressable>
  );
}

/** 아이콘 칸 크기. 구분선을 글자 시작 줄에 맞출 때도 쓴다 */
const ICON_TILE = 36;

const styles = StyleSheet.create({
  section: { gap: spacing.sm },
  title: { fontWeight: '700', paddingHorizontal: spacing.sm },
  group: { backgroundColor: colors.surface, borderRadius: radii.lg, overflow: 'hidden' },
  separator: { height: 1, backgroundColor: colors.border, marginLeft: spacing.lg },
  separatorIcon: { marginLeft: spacing.lg + ICON_TILE + spacing.md },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    minHeight: 56,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
  },
  pressed: { backgroundColor: colors.background },
  iconTile: {
    width: ICON_TILE,
    height: ICON_TILE,
    borderRadius: radii.md,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.background,
  },
  iconTileAccent: { backgroundColor: colors.primarySoft },
  text: { flex: 1, gap: 2 },
});
