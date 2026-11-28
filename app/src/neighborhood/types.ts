// 동네 응답 형식 (backend neighborhood/internal/web/NeighborhoodResponse, MyNeighborhoodController)

export type NeighborhoodStatus = 'VALID' | 'RETIRED';

/** 백엔드 NeighborhoodResponse 그대로. representativePoint는 동네 대표점(사람 위치 아님)이지만 앱은 쓰지 않는다. */
export type NeighborhoodResponse = {
  id: string;
  sidoName: string;
  sigunguName: string;
  eupmyeondongName: string;
  fullName: string;
  shortName: string;
  representativePoint: { latitude: number; longitude: number } | null;
  forecastGrid: { nx: number; ny: number } | null;
  status: NeighborhoodStatus;
};

/** 화면이 쓰는 동네 정보. 좌표 필드를 떼어 내 캐시·저장 어디에도 좌표가 섞이지 않게 한다. */
export type NeighborhoodSummary = {
  id: string;
  sidoName: string;
  sigunguName: string;
  eupmyeondongName: string;
  fullName: string;
  shortName: string;
  /** 관심 동네에 이용자가 붙인 별칭(예: 회사). 관심 동네 목록에서만 채워진다 */
  alias?: string | null;
};

/** 백엔드 MyNeighborhoodController.InterestNeighborhoodResponse: 동네 응답 + 별칭(없으면 null) */
export type InterestNeighborhoodResponse = NeighborhoodResponse & { alias: string | null };

/** 백엔드 MyNeighborhoodController.CurrentNeighborhoodResponse. 현재 동네가 없으면 neighborhood=null(정상). */
export type CurrentNeighborhoodResponse = {
  neighborhood: NeighborhoodResponse | null;
  confirmedAt: string | null;
};

/** 백엔드 MyNeighborhoodController.MergeResponse */
export type MergeResponse = {
  interests: InterestNeighborhoodResponse[];
  /** 이미 등록됨·폐지·없는 동네라 건너뛴 ID */
  skipped: string[];
  /** 최대 개수를 넘어 버린 ID */
  discarded: string[];
};

export function toSummary(response: NeighborhoodResponse): NeighborhoodSummary {
  return {
    id: response.id,
    sidoName: response.sidoName,
    sigunguName: response.sigunguName,
    eupmyeondongName: response.eupmyeondongName,
    fullName: response.fullName,
    shortName: response.shortName,
  };
}

export function toInterest(response: InterestNeighborhoodResponse): NeighborhoodSummary {
  return { ...toSummary(response), alias: response.alias ?? null };
}

/** 별칭 정리: 앞뒤 공백을 지우고, 비면 별칭 없음(null) */
export function normalizeAlias(alias: string | null | undefined): string | null {
  const trimmed = alias?.trim() ?? '';
  return trimmed === '' ? null : trimmed;
}
