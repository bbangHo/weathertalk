// '지금 위치 날씨 보기' — 버튼을 눌렀을 때만 위치를 읽고, 그 동네를 보기만 한다(저장·계정 연결 없음).
import { viewingStore } from '@/neighborhood/viewingStore';

import { requestLocationPermission } from './deviceLocation';
import { judgeCurrentNeighborhood } from './judgeCurrentNeighborhood';

export const LOCATION_VIEW_TITLE = '지금 위치 날씨 보기';
export const LOCATION_VIEW_HINT = '지금 위치는 저장하지 않고 날씨를 볼 때만 써요';

/** @returns 성공하면 null, 아니면 화면에 보일 안내 */
export async function viewCurrentLocation(): Promise<string | null> {
  const { permission } = await requestLocationPermission();
  if (permission !== 'granted') {
    return '위치를 켜지 않았어요. 설정에서 켜거나 동네 이름으로 찾아 주세요.';
  }
  const result = await judgeCurrentNeighborhood();
  if (result.status !== 'resolved') {
    return '지금 위치의 동네를 찾지 못했어요. 동네 이름으로 찾아 주세요.';
  }
  const { id } = result.neighborhood;
  // 내 동네면 평소 보기와 같다(이미 계정에 있는 동네라 새로 알려지는 것이 없다).
  if (id === viewingStore.getState().current?.neighborhoodId) {
    await viewingStore.setViewing(id);
  } else {
    viewingStore.viewGps(id);
  }
  return null;
}
