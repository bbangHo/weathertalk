// 앱 진입 판단 (07 §2 흐름, 규칙 2·3·6, §6.1 현재 동네·마지막으로 보던 동네). 부수효과 없는 순수 함수만 둔다.
import type { StoredCurrentNeighborhood } from '@/storage';

export type LocationPermission = 'granted' | 'denied' | 'undetermined';

export type EntryInput = {
  onboardingCompleted: boolean;
  current: StoredCurrentNeighborhood | null;
  lastViewedNeighborhoodId: string | null;
};

export type EntryDecision =
  | { screen: 'welcome' }
  | {
      screen: 'home';
      /** 처음 보여줄 보는 동네. null이면 "동네를 골라 주세요" */
      viewingNeighborhoodId: string | null;
    };

export function decideEntry(input: EntryInput): EntryDecision {
  if (!input.onboardingCompleted) {
    return { screen: 'welcome' };
  }
  return { screen: 'home', viewingNeighborhoodId: input.lastViewedNeighborhoodId ?? input.current?.neighborhoodId ?? null };
}

/**
 * 재판정 결과를 보는 동네에 반영한다(규칙 6): 보는 동네가 이전 현재 동네였을 때만 따라 바꾼다.
 * 보는 동네가 아예 없으면 판정된 현재 동네를 보는 동네로 정한다.
 */
export function followJudgement(params: {
  viewingNeighborhoodId: string | null;
  previousCurrentId: string | null;
  nextCurrentId: string;
}): string {
  const { viewingNeighborhoodId, previousCurrentId, nextCurrentId } = params;
  if (viewingNeighborhoodId === null) {
    return nextCurrentId;
  }
  if (previousCurrentId !== null && viewingNeighborhoodId === previousCurrentId) {
    return nextCurrentId;
  }
  return viewingNeighborhoodId;
}
