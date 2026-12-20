import type { TermsResponse } from './api';

export const TOSS_TERMS_V3 = {
  SERVICE: 'https://bbangho-server.duckdns.org/legal/terms',
  PRIVACY: 'https://bbangho-server.duckdns.org/legal/privacy',
} as const;

/** 약관 본문 링크는 외부 브라우저에서 열 수 있는 웹 주소만 사용한다. */
export function termsLink(value: string | null | undefined): string | null {
  const url = value?.trim();
  return url && /^https?:\/\/[^/?#\s]+(?:[/?#][^\s]*)?$/i.test(url) ? url : null;
}

/** 토스 동의 화면에서는 서버가 활성화한 버전과 해당 문서 주소를 함께 확인한다. */
export function canAgreeToTossTerms(terms: TermsResponse[]): boolean {
  return terms.length > 0 && terms.every(({ kind, version, contentUrl }) => {
    if (kind !== 'SERVICE' && kind !== 'PRIVACY') {
      return true;
    }
    const url = termsLink(contentUrl);
    if (version === 3) {
      return url === TOSS_TERMS_V3[kind];
    }
    return version > 3 && url !== null && url !== `${TOSS_TERMS_V3[kind]}-google`;
  });
}
