// GPS → 동네 판정과 '내 동네' 정하기. 판정은 기기 안에서 하고(localNeighborhood) 좌표는 버린다.
// GPS 결과는 보기에만 쓴다(viewLocation). 계정에 붙는 '내 동네'는 사용자가 검색해 고른 값뿐이다.
import type { ApiClient } from '@/api/client';
import { setMemberCurrentNeighborhood } from '@/neighborhood/api';
import type { NeighborhoodSummary } from '@/neighborhood/types';
import type { ViewingStore } from '@/neighborhood/viewingStore';

import { getLocationForJudgement, getLocationPermission } from './deviceLocation';
import { locateLocally } from './localNeighborhood';

export type JudgeResult =
  | { status: 'resolved'; neighborhood: NeighborhoodSummary }
  | { status: 'no-permission' }
  | { status: 'failed'; error: unknown };

let inFlight: Promise<JudgeResult> | null = null;

/** 좌표 → 동네. 아무것도 저장하지 않는다. 동시에 여러 곳에서 불러도 좌표 받기는 한 번만 한다. */
export function judgeCurrentNeighborhood(): Promise<JudgeResult> {
  if (!inFlight) {
    inFlight = run().finally(() => {
      inFlight = null;
    });
  }
  return inFlight;
}

async function run(): Promise<JudgeResult> {
  const { permission } = await getLocationPermission();
  if (permission !== 'granted') {
    return { status: 'no-permission' };
  }
  try {
    // 좌표는 이 함수 안의 지역 값으로만 존재한다.
    const location = await getLocationForJudgement();
    const neighborhood = locateLocally(location.latitude, location.longitude);
    return neighborhood
      ? { status: 'resolved', neighborhood }
      : { status: 'failed', error: new Error('지금 위치의 동네를 찾지 못했어요.') };
  } catch (error) {
    // 오류 내용에 좌표가 없으므로 그대로 돌려준다.
    return { status: 'failed', error };
  }
}

/**
 * 사용자가 검색해 고른 동네를 내 동네·보는 동네로 정하고, 회원이면 서버에도 맞춘다.
 * 기기 반영은 서버 실패와 무관하게 끝난다. 서버 반영 실패는 던진다(호출한 화면이 알린다).
 */
export async function adoptNeighborhood(
  store: ViewingStore,
  neighborhoodId: string,
  member: { api: ApiClient } | null,
  now: () => Date = () => new Date(),
): Promise<void> {
  await store.applyJudgement(neighborhoodId, now().toISOString());
  await store.setViewing(neighborhoodId);
  if (member) {
    await setMemberCurrentNeighborhood(member.api, neighborhoodId);
  }
}
