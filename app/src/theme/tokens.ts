// 디자인 토큰. 라이트 모드만(app.json userInterfaceStyle: light).
// 홈 시안 D(테두리 없는 흰 카드 + 연회색 바탕, 파랑 강조 하나, 굵은 글씨로 위계)를 따른다.

import { Platform, type ViewStyle } from 'react-native';

export const colors = {
  primary: '#2F6FED',
  primaryPressed: '#2459C4',
  onPrimary: '#FFFFFF',
  // 연한 강조 배경(선택된 항목 바탕, 남기기 시트 아이콘 바탕 등)
  primarySoft: '#E8F3FF',
  // 밝은 바탕(하늘 위 반투명 카드·연파랑·회색) 위 파랑 글자. primary는 그 위에서 4.5:1이 안 돼(3.8~4.5) 글자에는 이 값을 쓴다.
  // 가장 어두운 바탕인 skyTop 위에서도 4.69:1
  primaryText: '#1A4CA8',

  background: '#F2F4F6',
  /** background와 같은 색의 완전 투명(아래 고정 버튼 위 흐려지는 띠의 시작) */
  backgroundClear: 'rgba(242, 244, 246, 0)',
  surfaceClear: 'rgba(255, 255, 255, 0)',
  surface: '#FFFFFF',
  // 흰 바탕 화면(홈·기록·커뮤니티) 위 옅은 회색 카드
  surfaceSoft: '#F7F8FA',
  // 흰 카드 위·회색 바탕 위 어디서나 보이는 보조 버튼 바탕
  surfaceMuted: '#E8EBEF',
  border: '#E5E8EB',

  textPrimary: '#191F28',
  textSecondary: '#4E5968',
  textDisabled: '#A3ACB9',

  // 반투명 카드·회색 버튼 바탕 위 4.5:1 이상(이전 #D93B3B는 3.8~4.4)
  danger: '#C22F2F',
  warning: '#E59A1A',
  success: '#2E9E5B',

  // 민감도 그룹 강조색 (SCR-01 3그룹 카드)
  heatSensitive: '#F06A3A',
  normal: '#2F6FED',
  coldSensitive: '#3AA0F0',

  disabledBackground: '#E9EDF3',

  // 날씨 아이콘 상태별 색
  weatherSun: '#F2A516',
  weatherMoon: '#5B6BC0',
  weatherCloud: '#8A94A6',
  weatherRain: '#2F6FED',
  weatherSnow: '#5FA8E8',

  // 홈 A′(애플 스타일): 하늘 그라데이션 바탕 위 흰 반투명 카드
  skyTop: '#9CCBFF',
  skyMid: '#D6EAFF',
  glass: 'rgba(255, 255, 255, 0.78)',
  glassEdge: 'rgba(255, 255, 255, 0.7)',
  // 떠 있는 탭바 판. 뒤로 지나가는 글자가 비치지 않게 불투명
  tabBar: '#FFFFFF',
  // 그림자 색(하늘색 바탕에 어울리는 짙은 남색)
  shadow: '#1B3A6B',
  // 예보 vs 주민 배너(색으로 뜻을 전하므로 불투명)
  warningSoft: '#FFF4E5',
  warningText: '#8A4B08',
  // 로그인 수단 브랜드 색(카카오 노랑 + 검정 글자, 애플 검정)
  kakao: '#FEE500',
  kakaoText: '#191919',
  apple: '#000000',
  // 시트·대화상자 뒤를 가리는 반투명 검정
  scrim: 'rgba(0, 0, 0, 0.4)',
  // 사진 크게 보기 바탕(사진에 집중하도록 거의 불투명)
  viewerBackdrop: 'rgba(0, 0, 0, 0.9)',
} as const;

/** 체감 온도 단계별 옅은 바탕(1~3 추움, 5~7 더움). 방향만 알리고 어느 답도 권하지 않는다 */
export const temperatureTints: Record<number, string> = {
  1: '#D6E8FF',
  2: '#E3EFFF',
  3: '#F0F6FF',
  4: '#E8EBEF',
  5: '#FFF6EC',
  6: '#FFEDD9',
  7: '#FFE3C4',
};

/** 현장 제보 종류별 막대 색(장식: 수는 글자가 말한다) */
export const fieldReportColors = {
  RAIN: '#2F6FED',
  SNOW: '#5FA8E8',
  OVERCAST: '#8A94A6',
  CLEAR: '#FFC342',
  DUST_BAD: '#E59A1A',
  AIR_CLEAN: '#2E9E5B',
} as const;

/** 체질별 아바타 점 색(나 같은 사람 말풍선·인기글 작성자). 장식이라 글자 대비 기준은 받지 않는다 */
export const sensitivityColors = {
  COLD_SENSITIVE: '#64A8FF',
  NORMAL: '#FFC342',
  HEAT_SENSITIVE: '#FF8A65',
} as const;

// 간격·모서리·크기는 모두 4의 배수(기본 단위 4)
export const spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  /** 카드 안쪽 여백 */
  card: 20,
  xl: 24,
  xxl: 32,
} as const;

export const radii = {
  sm: 8,
  /** 버튼·입력칸 */
  md: 12,
  /** 버튼(A′ 높이 54 · 모서리 16) */
  button: 16,
  /** 말풍선(꼬리 쪽 한 모서리만 xs) */
  bubble: 16,
  /** 카드 */
  lg: 24,
  /** 홈 지금 날씨 카드 */
  xl: 28,
  pill: 999,
} as const;

export const sizes = {
  /** 주요 버튼 높이 */
  button: 54,
  /** 누르는 영역의 최소 크기 */
  touch: 44,
  /** 하단 탭바 높이 */
  tabBar: 64,
  /** 원형 사진·아이콘 바탕 */
  avatar: 36,
  /** 시트 손잡이 너비 */
  handle: 36,
} as const;

/** 말풍선 꼬리 모서리 */
export const BUBBLE_TAIL_RADIUS = 4;

// Android의 elevation은 반투명 카드 안으로 그림자가 사각형으로 비친다. 그래서 Android만 boxShadow를 쓴다.
function shadow(opacity: number, radius: number, offsetY: number): ViewStyle {
  return Platform.OS === 'android'
    ? { boxShadow: `0px ${offsetY}px ${radius}px rgba(27, 58, 107, ${opacity})` }
    : { shadowColor: colors.shadow, shadowOpacity: opacity, shadowRadius: radius, shadowOffset: { width: 0, height: offsetY } };
}

/** 하늘 바탕 위 카드 그림자(시안 A′ 값) */
export const shadows = {
  card: shadow(0.06, 16, 4),
  hero: shadow(0.08, 24, 8),
  tabBar: shadow(0.14, 24, 8),
};

export const typography = {
  display: { fontSize: 28, lineHeight: 36, fontWeight: '800' },
  /** 탭 첫 화면 큰 제목(홈 동네 이름) */
  largeTitle: { fontSize: 34, lineHeight: 40, fontWeight: '800', letterSpacing: -0.7 },
  /** 홈 날씨 카드의 큰 기온: 시안 A′처럼 굵게, 자간을 좁혀 */
  hero: { fontSize: 72, lineHeight: 80, fontWeight: '700', letterSpacing: -2 },
  title: { fontSize: 22, lineHeight: 32, fontWeight: '800' },
  heading: { fontSize: 18, lineHeight: 24, fontWeight: '700' },
  body: { fontSize: 15, lineHeight: 24, fontWeight: '400' },
  caption: { fontSize: 13, lineHeight: 20, fontWeight: '400' },
  button: { fontSize: 15, lineHeight: 20, fontWeight: '700' },
  /** 말풍선 안 강조 한 줄(나 같은 사람 "조금 추워요") */
  lead: { fontSize: 20, lineHeight: 28, fontWeight: '700' },
  /** 하단 탭 라벨(최소 글자 크기 12) */
  tabLabel: { fontSize: 12, lineHeight: 16, fontWeight: '600' },
  /** body·caption의 굵은 짝(강조 한 줄, 선택된 항목) */
  bodyStrong: { fontSize: 15, lineHeight: 24, fontWeight: '700' },
  captionStrong: { fontSize: 13, lineHeight: 20, fontWeight: '700' },
} as const;

export type TypographyVariant = keyof typeof typography;
