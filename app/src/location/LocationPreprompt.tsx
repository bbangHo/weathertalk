// 위치 권한 사전 안내 (07 §2 규칙 3: 위치가 필요한 행동 시점에 사전 안내부터). 동네 전환 시트와 쓰기 화면이 함께 쓴다.
import { useState } from 'react';
import { Linking, StyleSheet, View } from 'react-native';

import { AppText, Button } from '@/components/ui';
import { spacing } from '@/theme';

import { requestLocationPermission } from './deviceLocation';
import { clearLocationDeclined, recordLocationDeclined } from './prepromptHistory';

export function LocationPreprompt({ onAccept, onDecline }: { onAccept: () => void; onDecline: () => void }) {
  return (
    <View style={styles.box} testID="location-preprompt">
      <AppText>현재 동네를 찾으려면 위치가 필요해요. 위치는 동네 판정에만 쓰고 저장하지 않아요.</AppText>
      <Button title="위치 켜기" onPress={onAccept} testID="location-preprompt-accept" />
      <Button title="나중에" variant="secondary" onPress={onDecline} testID="location-preprompt-decline" />
    </View>
  );
}

/**
 * 쓰기 중 위치가 꺼져 있을 때: "위치 켜고 다시 확인" → 사전 안내 → 권한 창. 허용하면 onEnabled로 같은 쓰기를 다시 한다(화면 입력은 그대로).
 * 다시 물을 수 없으면 설정 앱으로 안내한다 — 돌아와 화면의 "다시 시도"를 누르면 된다.
 */
export function WriteLocationOff({ canAskAgain, onEnabled }: { canAskAgain: boolean; onEnabled: () => Promise<void> }) {
  const [askable, setAskable] = useState(canAskAgain);
  const [preprompt, setPreprompt] = useState(false);

  const accept = async () => {
    setPreprompt(false);
    const result = await requestLocationPermission();
    if (result.permission === 'granted') {
      await clearLocationDeclined().catch(() => undefined);
      await onEnabled();
      return;
    }
    setAskable(result.canAskAgain);
    await recordLocationDeclined().catch(() => undefined);
  };

  const decline = async () => {
    setPreprompt(false);
    await recordLocationDeclined().catch(() => undefined);
  };

  if (preprompt) {
    return <LocationPreprompt onAccept={accept} onDecline={decline} />;
  }
  return (
    <View style={styles.box}>
      <AppText variant="caption" tone="secondary">
        {askable ? '위치를 켜면 지금 있는 동네를 바로 확인해요.' : '설정에서 위치를 켜고 돌아와 다시 시도해 주세요.'}
      </AppText>
      {askable ? (
        <Button
          title="위치 켜고 다시 확인"
          variant="secondary"
          onPress={() => setPreprompt(true)}
          testID="write-location-enable"
        />
      ) : (
        <Button
          title="설정에서 위치 켜기"
          variant="secondary"
          onPress={() => Linking.openSettings()}
          testID="write-location-settings"
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { gap: spacing.sm },
});
