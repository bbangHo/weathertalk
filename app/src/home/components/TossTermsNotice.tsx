import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { AppText } from '@/components/ui';
import { IS_TOSS_MINIAPP } from '@/platform/features';
import { openExternalLink } from '@/platform/openExternalLink';
import { colors, radii, spacing } from '@/theme';

const EFFECTIVE_AT = Date.parse('2027-01-04T00:00:00+09:00');

const documents = [
  { label: '이용약관 3판', url: 'https://bbangho-server.duckdns.org/legal/terms' },
  { label: '개인정보 처리방침 3판', url: 'https://bbangho-server.duckdns.org/legal/privacy' },
];

export function TossTermsNotice() {
  const [visible, setVisible] = useState(() => IS_TOSS_MINIAPP && Date.now() < EFFECTIVE_AT);
  useEffect(() => {
    if (!visible) {
      return;
    }
    const timer = setTimeout(() => setVisible(false), Math.max(0, EFFECTIVE_AT - Date.now()));
    return () => clearTimeout(timer);
  }, [visible]);

  if (!visible) {
    return null;
  }

  return (
    <View style={styles.notice}>
      <AppText variant="heading" accessibilityRole="header">약관 및 개인정보 처리방침 개정 안내</AppText>
      <AppText>토스용 이용약관과 개인정보 처리방침 3판이 2027년 1월 4일 0시(한국시간)부터 적용됩니다.</AppText>
      <AppText tone="secondary">기존 회원은 시행 후 앱에서 새 문서를 확인하고 동의해 주세요.</AppText>
      <View style={styles.links}>
        {documents.map(({ label, url }) => (
          <Pressable
            key={url}
            accessibilityRole="link"
            accessibilityLabel={label}
            style={styles.link}
            onPress={() => openExternalLink(url).catch(() => undefined)}
          >
            <AppText style={styles.linkText}>{label}</AppText>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  notice: { backgroundColor: colors.background, borderRadius: radii.lg, padding: spacing.md, gap: spacing.sm },
  links: { flexDirection: 'row', flexWrap: 'wrap', columnGap: spacing.md },
  link: { minHeight: 44, justifyContent: 'center' },
  linkText: { color: colors.primaryText, textDecorationLine: 'underline' },
});
