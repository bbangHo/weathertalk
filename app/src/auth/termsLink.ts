/** 약관 본문 링크는 외부 브라우저에서 열 수 있는 웹 주소만 사용한다. */
export function termsLink(value: string | null | undefined): string | null {
  const url = value?.trim();
  return url && /^https?:\/\/[^/?#\s]+(?:[/?#][^\s]*)?$/i.test(url) ? url : null;
}
