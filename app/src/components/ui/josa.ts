// 이름 뒤 조사(은/는, 으로/로). 화면 문구에 서버가 준 이름(동네·태그)을 넣을 때 쓴다.

/** 마지막 글자의 받침 번호(0이면 받침 없음, 한글이 아니면 null) */
function finalConsonant(word: string): number | null {
  const code = word.charCodeAt(word.length - 1) - 0xac00;
  if (code < 0 || code > 11171) {
    return null;
  }
  return code % 28;
}

/** "역삼1동은", "망원동은" / 한글이 아니면 받침 있는 쪽으로 */
export function withTopic(word: string): string {
  const last = finalConsonant(word);
  return `${word}${last === 0 ? '는' : '은'}`;
}

/** "목도리를", "장갑을" */
export function withObject(word: string): string {
  const last = finalConsonant(word);
  return `${word}${last === 0 ? '를' : '을'}`;
}

/** "조금 추움으로", "딱 좋아요로". ㄹ 받침은 "로" */
export function withDirection(word: string): string {
  const last = finalConsonant(word);
  return `${word}${last === 0 || last === 8 ? '로' : '으로'}`;
}
