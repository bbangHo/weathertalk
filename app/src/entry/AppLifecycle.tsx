// 앱 시작·포그라운드 복귀 처리 (07 §2 규칙 6·9·11, §6.1)
// - 스플래시: 세션 복원 + 기기 저장값 읽기가 끝나면 내린다. 홈은 마지막 홈 응답을 먼저 보여준다.
// - 위치는 여기서 읽지 않는다. '지금 위치 날씨 보기'를 누를 때만 읽는다
// - 기기 확인(실패해도 화면을 막지 않음)
// - 가입 중 종료됐던 보류 행동: 회원이면 복원, 아니면 지움(07 §3 규칙 6)
import { useQueryClient } from '@tanstack/react-query';
import * as SplashScreen from 'expo-splash-screen';
import { useEffect } from 'react';
import { AppState } from 'react-native';

import { api } from '@/api';
import { syncDevice } from '@/device/deviceSync';
import { homeCache } from '@/home/homeCache';
import { viewingStore } from '@/neighborhood/viewingStore';
import { resumePendingOnLaunch } from '@/pending/restore';
import { sessionStore } from '@/session/sessionStore';

import { decideEntry } from './entryDecision';

function waitForSessionRestored(): Promise<void> {
  if (sessionStore.getState().status !== 'restoring') {
    return Promise.resolve();
  }
  return new Promise((resolve) => {
    const unsubscribe = sessionStore.subscribe(() => {
      if (sessionStore.getState().status !== 'restoring') {
        unsubscribe();
        resolve();
      }
    });
  });
}

function isMember(): boolean {
  return sessionStore.getState().status === 'member';
}

/** 시작 때 한 번: 저장값을 읽고 진입 판단을 적용한다. */
export async function startApp(): Promise<void> {
  await Promise.all([
    waitForSessionRestored(),
    viewingStore.hydrate().catch(() => undefined),
    homeCache.load().catch(() => null),
  ]);
  const state = viewingStore.getState();
  const decision = decideEntry({
    onboardingCompleted: state.onboardingCompleted,
    current: state.current,
    lastViewedNeighborhoodId: state.viewingNeighborhoodId,
  });
  if (decision.screen === 'home' && decision.viewingNeighborhoodId !== state.viewingNeighborhoodId) {
    await viewingStore.setViewing(decision.viewingNeighborhoodId).catch(() => undefined);
  }
}

export function AppLifecycle() {
  const queryClient = useQueryClient();

  // GPS 보기를 벗어나면 그때 받은 응답을 버린다 — 나중에 같은 키를 계정 정보와 함께 다시 부르거나 익명 응답을 보여주지 않게.
  useEffect(() => {
    let gpsId: string | null = null;
    return viewingStore.subscribe(() => {
      const { gpsViewing, viewingNeighborhoodId } = viewingStore.getState();
      const left = gpsId !== null && (!gpsViewing || viewingNeighborhoodId !== gpsId) ? gpsId : null;
      gpsId = gpsViewing ? viewingNeighborhoodId : null;
      if (left) {
        queryClient.removeQueries({ predicate: (query) => query.queryKey.includes(left) });
      }
    });
  }, [queryClient]);

  useEffect(() => {
    let active = true;
    startApp()
      .catch(() => undefined)
      .finally(() => {
        if (active) {
          SplashScreen.hide();
        }
        void syncDevice(api);
        // 가입 중 앱이 종료됐던 경우(07 §3 규칙 6)
        resumePendingOnLaunch(isMember()).catch(() => undefined);
      });

    let previous = AppState.currentState;
    const subscription = AppState.addEventListener('change', (next) => {
      const cameToForeground = next === 'active' && previous !== 'active';
      previous = next;
      if (cameToForeground) {
        void syncDevice(api);
      }
    });
    return () => {
      active = false;
      subscription.remove();
    };
  }, []);

  return null;
}
