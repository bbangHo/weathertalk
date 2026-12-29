// 앱인토스 웹뷰에서는 Modal의 onRequestClose가 뒤로 가기를 받지 못해, 창은 남고 뒤 화면만 넘어간다(출시 가이드 위반).
// 창이 열린 동안만 토스 backEvent를 구독한다. 해제하면 기본 뒤로 가기로 돌아간다.
import { graniteEvent } from '@apps-in-toss/web-framework';
import { useEffect, useRef } from 'react';

export function useCloseOnBack(open: boolean, close: () => void): void {
  const latest = useRef(close);
  useEffect(() => {
    latest.current = close;
  });
  useEffect(() => {
    if (!open) return undefined;
    return graniteEvent.addEventListener('backEvent', { onEvent: () => latest.current() });
  }, [open]);
}
