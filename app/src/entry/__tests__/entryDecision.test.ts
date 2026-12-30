// 07 §2 진입 흐름
import { decideEntry, followJudgement } from '../entryDecision';

const base = { onboardingCompleted: true, current: null, lastViewedNeighborhoodId: null };

describe('decideEntry', () => {
  it('첫 실행이면 저장값과 무관하게 첫 실행 안내', () => {
    expect(decideEntry({ ...base, onboardingCompleted: false, lastViewedNeighborhoodId: 'N1' })).toEqual({ screen: 'welcome' });
  });

  it('마지막으로 보던 동네, 없으면 내 동네, 둘 다 없으면 없음', () => {
    const current = { neighborhoodId: 'C1', resolvedAt: '2026-10-14T00:00:00Z' };
    expect(decideEntry({ ...base, current, lastViewedNeighborhoodId: 'N1' })).toEqual({ screen: 'home', viewingNeighborhoodId: 'N1' });
    expect(decideEntry({ ...base, current })).toEqual({ screen: 'home', viewingNeighborhoodId: 'C1' });
    expect(decideEntry(base)).toEqual({ screen: 'home', viewingNeighborhoodId: null });
  });
});

describe('followJudgement (보는 동네가 현재 동네였을 때만 따라감)', () => {
  it('보는 동네 = 이전 현재 동네 → 새 현재 동네로', () => {
    expect(followJudgement({ viewingNeighborhoodId: 'C1', previousCurrentId: 'C1', nextCurrentId: 'C2' })).toBe('C2');
  });
  it('관심·검색 동네를 보는 중이면 그대로', () => {
    expect(followJudgement({ viewingNeighborhoodId: 'I1', previousCurrentId: 'C1', nextCurrentId: 'C2' })).toBe('I1');
  });
  it('이전 현재 동네가 없으면 보던 동네를 바꾸지 않는다', () => {
    expect(followJudgement({ viewingNeighborhoodId: 'S1', previousCurrentId: null, nextCurrentId: 'C2' })).toBe('S1');
  });
  it('보는 동네가 아예 없으면 현재 동네를 보는 동네로', () => {
    expect(followJudgement({ viewingNeighborhoodId: null, previousCurrentId: null, nextCurrentId: 'C2' })).toBe('C2');
  });
});

