// 창이 열려 있을 때 뒤로 가기로 창만 닫는다. 스토어 앱은 Modal의 onRequestClose가 맡아 할 일이 없다.
export function useCloseOnBack(_open: boolean, _close: () => void): void {}
