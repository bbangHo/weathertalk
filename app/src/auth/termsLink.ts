import type { TermsResponse } from './api';

const TOSS_TERMS_PATH = {
  SERVICE: '/legal/terms',
  PRIVACY: '/legal/privacy',
} as const;

const TERMS_ORIGIN = 'https://weather-talk.shop';
const LEGACY_TERMS_ORIGIN = 'https://bbangho-server.duckdns.org';

export const TOSS_TERMS_V3 = {
  SERVICE: `${TERMS_ORIGIN}${TOSS_TERMS_PATH.SERVICE}`,
  PRIVACY: `${TERMS_ORIGIN}${TOSS_TERMS_PATH.PRIVACY}`,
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
    const currentUrl = TOSS_TERMS_V3[kind];
    const legacyUrl = `${LEGACY_TERMS_ORIGIN}${TOSS_TERMS_PATH[kind]}`;
    if (version === 3) {
      return url === currentUrl || url === legacyUrl;
    }
    return version > 3 && url !== null && url !== `${currentUrl}-google` && url !== `${legacyUrl}-google`;
  });
}
