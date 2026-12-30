// 내 동네 없이 남기려 할 때: 고르러 가는 버튼. 고르고 돌아오면 같은 화면에서 다시 누른다.
import { router } from 'expo-router';

import { Button } from '@/components/ui';
import { routes } from '@/navigation/routes';

export const NO_MY_NEIGHBORHOOD = '내 동네를 먼저 골라 주세요';

export function PickMine() {
  return <Button title="내 동네 고르기" variant="secondary" onPress={() => router.push(routes.neighborhoodSearch())} testID="pick-mine" />;
}
