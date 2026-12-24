// SCR-01 날씨 섹션: 현재 날씨·시간별 예보·중기 예보와 출처 표시 (07 SCR-01 2·10·11, §1.4, owner-todos §3 출처 표시)
import Ionicons from '@expo/vector-icons/Ionicons';
import { useState, type ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { AppText, Button, SectionState } from '@/components/ui';
import { colors, radii, shadows, spacing } from '@/theme';

import {
  airGradeText,
  dateLabel,
  freshnessText,
  kstTimeText,
  NO_DATA,
  percentText,
  shortDate,
  precipitationTypeText,
  rawNumberText,
  temperatureText,
  windText,
} from '../format';
import { buildHourlyItems, uiStatus } from '../hourly';
import type { CurrentObservation, DailyForecast, DailyForecastDay, HomeSection, HourlyForecast } from '../types';
import { WeatherIcon } from './WeatherIcon';

type SectionProps<T> = {
  section: HomeSection<T>;
  onRetry: () => void | Promise<unknown>;
};

export function Card({
  title,
  children,
  testID,
  emphasized = false,
}: {
  /** 없으면 제목 줄 없이 그린다 */
  title?: string;
  children: ReactNode;
  testID?: string;
  /** 알림으로 들어와 이 섹션을 가리킬 때(07 §7.3) */
  emphasized?: boolean;
}) {
  return (
    <View
      style={[styles.card, emphasized && styles.cardEmphasized]}
      testID={testID}
      accessibilityState={emphasized ? { selected: true } : undefined}
    >
      {title ? <AppText variant="heading">{title}</AppText> : null}
      {children}
    </View>
  );
}

/** 빈 섹션의 다음 행동: 홈을 다시 부른다 */
export function Reload({ onPress }: { onPress: () => void | Promise<unknown> }) {
  return <Button title="다시 불러오기" variant="secondary" onPress={onPress} />;
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.row}>
      <AppText tone="secondary">{label}</AppText>
      <AppText>{value}</AppText>
    </View>
  );
}

function observationTimeText(observation: CurrentObservation): string {
  const time = kstTimeText(observation.observedAt);
  const usesForecast = Object.values(observation.sources).includes('FORECAST');
  const parts = [time ? `${time} 기준` : '관측 시각 정보 없음'];
  const freshness = freshnessText(observation.weatherFreshness);
  if (freshness) {
    parts.push(freshness);
  }
  if (usesForecast) {
    parts.push('일부 값은 예보예요');
  }
  return parts.join(' · ');
}

function precipitationText(observation: CurrentObservation): string {
  if (observation.precipitationPhrase) {
    return observation.precipitationPhrase;
  }
  const type = observation.precipitationType;
  const amount = observation.precipitation?.label ?? null;
  if (type === null || type === 'NONE') {
    return amount ?? (type === 'NONE' ? '없음' : NO_DATA);
  }
  return amount ? `${precipitationTypeText(type)} ${amount}` : precipitationTypeText(type);
}

/** 날씨 카드 맨 위 하늘 상태(해요체)와 그 색. 강수가 있으면 강수가 먼저다. 색만으로 뜻을 전하지 않게 글자로도 쓴다.
 * 글자색이라 반투명 카드 위 4.5:1 이상인 값만 쓴다(아이콘 색 weatherRain·weatherSnow·weatherMoon은 대비가 모자라다). */
export function skyPhrase(observation: Pick<CurrentObservation, 'sky' | 'dayNight' | 'precipitationType'>): {
  text: string;
  color: string;
} {
  switch (observation.precipitationType) {
    case 'RAIN':
      return { text: '비가 와요', color: colors.primaryText };
    case 'SHOWER':
      return { text: '소나기가 와요', color: colors.primaryText };
    case 'SNOW':
      return { text: '눈이 와요', color: colors.primaryText };
    case 'RAIN_SNOW':
      return { text: '비나 눈이 와요', color: colors.primaryText };
    default:
      break;
  }
  const night = observation.dayNight === 'NIGHT';
  switch (observation.sky) {
    case 'CLEAR':
      return night
        ? { text: '맑은 밤이에요', color: colors.primaryText }
        : { text: '맑아요', color: colors.warningText };
    case 'MOSTLY_CLOUDY':
      return { text: '구름이 많아요', color: colors.textSecondary };
    case 'OVERCAST':
      return { text: '흐려요', color: colors.textSecondary };
    default:
      return { text: '하늘 정보 없음', color: colors.textSecondary };
  }
}

function summaryLine(observation: CurrentObservation): string {
  const parts = [
    `체감 ${temperatureText(observation.feelsLike)}`,
    observation.precipitationPhrase ?? `강수 ${precipitationText(observation)}`,
  ];
  const air = observation.airQuality;
  const grade = air?.pm10Grade ?? air?.combinedGrade ?? null;
  if (grade) {
    parts.push(`미세먼지 ${airGradeText(grade)}`);
  }
  return parts.join(' · ');
}

/** KST 시각(시) */
function kstHour(now: number = Date.now()): number {
  return new Date(now + 9 * 60 * 60 * 1000).getUTCHours();
}

/** 오늘(KST) 날짜 문자열 YYYY-MM-DD */
function kstToday(now: number = Date.now()): string {
  return new Date(now + 9 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

/**
 * A′ 날씨 카드: 하늘 그라데이션 위 흰 반투명 카드. 하늘 상태 → 큰 기온 → 최고·최저 → 요약 줄,
 * 그 아래 구분선으로 나눠 '나 같은 사람'(children)과 다음 몇 시간 예보를 둔다.
 * 최고·최저는 중기 예보의 오늘 칸 값 그대로이고, 오늘 칸이 없으면 줄을 그리지 않는다.
 */
export function CurrentWeatherSection({
  section,
  onRetry,
  daily = null,
  hourly = null,
  children,
}: SectionProps<CurrentObservation> & {
  daily?: DailyForecast | null;
  hourly?: HourlyForecast | null;
  children?: ReactNode;
}) {
  const observation = section.data;
  const today = daily?.days.find((day) => day.date === kstToday()) ?? null;
  return (
    <View style={styles.glassCard} testID="section-current-weather" accessibilityLabel="지금 날씨">
      <SectionState status={uiStatus(section)} emptyMessage="지금 날씨 정보가 없어요" emptyAction={<Reload onPress={onRetry} />} onRetry={onRetry} plain>
        {observation ? (
          <CurrentWeatherBody observation={observation} today={today} hourly={hourly}>
            {children}
          </CurrentWeatherBody>
        ) : null}
      </SectionState>
    </View>
  );
}

/** 기온·하늘·요약 한 줄·관측 시각만 먼저 보이고, 나머지 수치와 대기질 출처는 '자세히'를 눌러 펼친다(SCR-01 2). */
function CurrentWeatherBody({
  observation,
  today,
  hourly,
  children,
}: {
  observation: CurrentObservation;
  today: DailyForecastDay | null;
  hourly: HourlyForecast | null;
  children?: ReactNode;
}) {
  const [expanded, setExpanded] = useState(false);
  const nextSlots = (hourly?.slots ?? []).slice(0, 6);
  const sky = skyPhrase(observation);
  // 관측 기온이 예보를 넘으면 "현재 7° · 최고 6°"처럼 어긋나 보여 관측값까지 넓힌다
  const widen = (pick: (...values: number[]) => number, forecast: number | null) =>
    forecast === null || observation.temperature === null ? forecast : pick(forecast, observation.temperature);
  const todayDate = kstToday();
  const hourNow = kstHour();
  return (
    <View style={styles.glassBody}>
      <View style={styles.hero}>
        <View style={styles.heroText}>
          <AppText style={[styles.skyText, { color: sky.color }]} testID="current-sky-phrase">
            {sky.text}
          </AppText>
          <AppText variant="hero" accessibilityLabel={`기온 ${temperatureText(observation.temperature)}`}>
            {temperatureText(observation.temperature, 0)}
          </AppText>
          {today ? (
            <View style={styles.hiLo} testID="today-hi-lo">
              <AppText style={styles.hiLoText}>{`최고 ${temperatureText(widen(Math.max, today.maxTemperature), 0)}`}</AppText>
              <AppText tone="secondary" style={styles.hiLoText}>
                {`최저 ${temperatureText(widen(Math.min, today.minTemperature), 0)}`}
              </AppText>
            </View>
          ) : null}
        </View>
        <WeatherIcon
          sky={observation.sky}
          dayNight={observation.dayNight}
          precipitationType={observation.precipitationType}
          size={56}
          testID="current-weather-icon"
        />
      </View>
      <AppText variant="caption" tone="secondary">
        {summaryLine(observation)}
      </AppText>
      {children ? (
        <>
          <View style={styles.hairline} />
          {children}
        </>
      ) : null}
      {nextSlots.length > 0 ? (
        <>
          <View style={styles.hairline} />
          <View style={styles.strip} testID="current-weather-hourly-strip">
            {nextSlots.map((slot, index) => {
              const isNow = index === 0 && slot.date === todayDate && slot.hour === hourNow;
              return (
                <View key={`strip-${index}`} style={styles.stripSlot}>
                  <AppText variant="caption" tone={isNow ? 'primary' : 'secondary'} style={isNow && styles.stripNow}>
                    {isNow ? '지금' : `${slot.hour}시`}
                  </AppText>
                  <WeatherIcon
                    sky={slot.sky}
                    dayNight={slot.dayNight}
                    precipitationType={slot.precipitationType}
                    size={24}
                  />
                  {/* "지금" 칸은 예보값이 아니라 큰 기온(실황)과 같게 — 한 화면에 "지금"이 두 값이면 틀려 보인다 */}
                  <AppText style={styles.stripTemp}>
                    {temperatureText((isNow ? observation.temperature : null) ?? slot.temperature, 0)}
                  </AppText>
                </View>
              );
            })}
          </View>
        </>
      ) : null}
      <View style={styles.meta}>
        <AppText variant="caption" tone="secondary" testID="observation-time" style={styles.metaTime}>
          {observationTimeText(observation)}
        </AppText>
        <Pressable
          testID="current-weather-toggle"
          accessibilityRole="button"
          accessibilityLabel={expanded ? '세부 접기' : '습도·바람·자외선·미세먼지 자세히'}
          accessibilityState={{ expanded }}
          hitSlop={8}
          onPress={() => setExpanded((value) => !value)}
          style={({ pressed }) => [styles.toggle, pressed && styles.togglePressed]}
        >
          <AppText variant="caption" tone="secondary" style={styles.toggleText}>
            {expanded ? '접기' : '자세히'}
          </AppText>
          <Ionicons name={expanded ? 'chevron-up' : 'chevron-down'} size={16} color={colors.textSecondary} />
        </Pressable>
      </View>
      {expanded ? <CurrentWeatherDetails observation={observation} /> : null}
    </View>
  );
}

function CurrentWeatherDetails({ observation }: { observation: CurrentObservation }) {
  const air = observation.airQuality;
  const uv = observation.uv;
  const airTime = kstTimeText(air?.measuredAt ?? null);
  const airFreshness = air ? freshnessText(air.freshness) : null;
  return (
    <View style={styles.body} testID="current-weather-details">
      <View style={styles.divider} />
      <Row label="체감온도" value={temperatureText(observation.feelsLike)} />
      <Row label="강수" value={precipitationText(observation)} />
      <Row label="습도" value={percentText(observation.humidity)} />
      <Row label="바람" value={windText(observation.windSpeed)} />

      <View style={styles.divider} />
      <Row label="자외선" value={uv ? `${uv.gradeLabel}${uv.value !== null ? ` (${uv.value})` : ''}` : NO_DATA} />
      {uv?.guidance ? (
        <AppText variant="caption" tone="secondary">
          {uv.guidance}
        </AppText>
      ) : null}

      <View style={styles.divider} />
      <Row label="미세먼지" value={`${airGradeText(air?.pm10Grade)} · ${rawNumberText(air?.pm10, '㎍/㎥')}`} />
      <Row label="초미세먼지" value={`${airGradeText(air?.pm25Grade)} · ${rawNumberText(air?.pm25, '㎍/㎥')}`} />
      <AppText variant="caption" tone="secondary">
        {[air?.stationName ? `${air.stationName} 측정소` : null, airTime ? `${airTime} 측정` : null, airFreshness]
          .filter(Boolean)
          .join(' · ') || '측정 정보 없음'}
      </AppText>
      <AppText variant="caption" tone="secondary" testID="air-attribution">
        자료: 환경부/한국환경공단 에어코리아 · 실시간 자료라 오류가 있을 수 있어요
      </AppText>
    </View>
  );
}

export function HourlyForecastSection({
  section,
  onRetry,
  emphasized = false,
}: SectionProps<HourlyForecast> & { emphasized?: boolean }) {
  const forecast = section.data;
  return (
    <Card title="시간별 예보" testID="section-hourly" emphasized={emphasized}>
      <SectionState status={uiStatus(section)} emptyMessage="시간별 예보가 아직 없어요" emptyAction={<Reload onPress={onRetry} />} onRetry={onRetry} plain>
        {forecast ? <HourlyBody forecast={forecast} emphasized={emphasized} /> : null}
      </SectionState>
    </Card>
  );
}

/** 강수 예보 알림으로 들어오면 weather가 준 다음 강수 시작 칸을 강조한다(07 §7.3). 시작 시각은 판정하지 않고 받은 값과 같은 칸만 찾는다. */
function HourlyBody({ forecast, emphasized }: { forecast: HourlyForecast; emphasized: boolean }) {
  const items = buildHourlyItems(forecast.slots);
  const next = emphasized ? forecast.nextPrecipitation : null;
  const startsAt = next ? Date.parse(next.startsAt) : NaN;
  const issued = kstTimeText(forecast.issuedAt);
  const freshness = freshnessText(forecast.freshness);
  return (
    <View style={styles.body}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.hourlyList}>
        {items.map((item) =>
          item.kind === 'date' ? (
            <View key={item.key} style={styles.dateMarker} testID="hourly-date-marker">
              <AppText variant="caption" tone="secondary">
                {dateLabel(item.date)}
              </AppText>
            </View>
          ) : (
            <View
              key={item.key}
              style={[styles.hourlySlot, Date.parse(item.slot.forecastAt) === startsAt && styles.hourlySlotEmphasized]}
              testID={Date.parse(item.slot.forecastAt) === startsAt ? 'hourly-slot-precipitation-start' : 'hourly-slot'}
            >
              <AppText variant="caption" tone="secondary">
                {`${item.slot.hour}시`}
              </AppText>
              <WeatherIcon
                sky={item.slot.sky}
                dayNight={item.slot.dayNight}
                precipitationType={item.slot.precipitationType}
              />
              <AppText>{temperatureText(item.slot.temperature, 0)}</AppText>
              <AppText variant="caption" tone="secondary">
                {item.slot.precipitationProbability === null ? '-' : `${item.slot.precipitationProbability}%`}
              </AppText>
            </View>
          ),
        )}
      </ScrollView>
      {next ? (
        <AppText testID="hourly-next-precipitation">
          {`${kstTimeText(next.startsAt) ?? ''}부터 ${next.phrase ?? precipitationTypeText(next.type)} 예상`}
        </AppText>
      ) : null}
      <AppText variant="caption" tone="secondary">
        {[issued ? `${issued} 발표` : null, freshness].filter(Boolean).join(' · ') || ' '}
      </AppText>
    </View>
  );
}

export function DailyForecastSection({ section, onRetry }: SectionProps<DailyForecast>) {
  const forecast = section.data;
  // 막대의 기준: 받은 기간 전체의 가장 낮은 최저 ~ 가장 높은 최고
  const temps = (forecast?.days ?? [])
    .flatMap((day) => [day.minTemperature, day.maxTemperature])
    .filter((value): value is number => value !== null);
  const range = { low: Math.min(...temps), high: Math.max(...temps) };
  return (
    <Card title="주간 예보" testID="section-daily">
      <SectionState status={uiStatus(section)} emptyMessage="주간 예보가 아직 없어요" emptyAction={<Reload onPress={onRetry} />} onRetry={onRetry} plain>
        {forecast ? (
          <View style={styles.body}>
            {forecast.days.map((day) => (
              <DailyRow key={day.date} day={day} range={range} />
            ))}
            {freshnessText(forecast.freshness) ? (
              <AppText variant="caption" tone="secondary">
                {freshnessText(forecast.freshness)}
              </AppText>
            ) : null}
          </View>
        ) : null}
      </SectionState>
    </Card>
  );
}

/** 주간 예보 한 줄: 요일 날짜 | 오전·오후 하늘 | 최저 · 온도 범위 막대 · 최고 */
function DailyRow({ day, range }: { day: DailyForecastDay; range: { low: number; high: number } }) {
  const short = shortDate(day.date);
  const span = range.high - range.low || 1;
  const { minTemperature: min, maxTemperature: max } = day;
  return (
    <View style={styles.dailyRow} testID="daily-day">
      <View style={styles.dailyDate} accessible accessibilityLabel={dateLabel(day.date)}>
        <AppText style={styles.dailyWeekday}>{day.date === kstToday() ? '오늘' : short.weekday}</AppText>
        <AppText variant="caption" tone="secondary">
          {short.monthDay}
        </AppText>
      </View>
      {day.source === null ? (
        <AppText tone="secondary">{NO_DATA}</AppText>
      ) : (
        <>
          <View style={styles.dailyIcons}>
            <WeatherIcon sky={day.amSky} precipitationType={day.amPrecipitationType} labelPrefix="오전" />
            <WeatherIcon sky={day.pmSky} precipitationType={day.pmPrecipitationType} labelPrefix="오후" />
          </View>
          <AppText tone="secondary" style={styles.dailyTemp}>
            {temperatureText(min, 0)}
          </AppText>
          <View style={styles.dailyTrack}>
            {min !== null && max !== null ? (
              <View
                style={[
                  styles.dailyBar,
                  { left: `${((min - range.low) / span) * 100}%`, width: `${((max - min) / span) * 100}%` },
                ]}
                testID="daily-range-bar"
              />
            ) : null}
          </View>
          <AppText style={styles.dailyTemp}>{temperatureText(max, 0)}</AppText>
        </>
      )}
    </View>
  );
}

/** 기상청 공공누리 제1유형 출처 표시 */
export function WeatherAttribution() {
  return (
    <AppText variant="caption" tone="secondary" style={styles.attribution} testID="kma-attribution">
      날씨 자료: 기상청
    </AppText>
  );
}

const styles = StyleSheet.create({
  // A′: 하늘 바탕 위 흰 반투명 카드(시안 radius 24 · padding 20 · 그림자 0/4/16)
  card: {
    backgroundColor: colors.glass,
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: colors.glassEdge,
    padding: spacing.card,
    gap: spacing.md,
    ...shadows.card,
  },
  cardEmphasized: { borderColor: colors.primary, borderWidth: 2 },
  body: { gap: spacing.sm },
  // 지금 날씨 카드: 다른 카드보다 모서리·그림자가 조금 크다(시안 radius 28 · 그림자 0/8/24)
  glassCard: {
    backgroundColor: colors.glass,
    borderRadius: radii.xl,
    borderWidth: 1,
    borderColor: colors.glassEdge,
    padding: spacing.card,
    ...shadows.hero,
  },
  glassBody: { gap: spacing.lg },
  skyText: { fontWeight: '700' },
  hero: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm },
  heroText: { flex: 1 },
  hiLo: { flexDirection: 'row', gap: spacing.md },
  hiLoText: { fontWeight: '700' },
  hairline: { height: 1, backgroundColor: colors.border },
  strip: { flexDirection: 'row', justifyContent: 'space-between' },
  stripSlot: { alignItems: 'center', gap: spacing.xs, minWidth: 40 },
  stripTemp: { fontWeight: '700' },
  stripNow: { fontWeight: '700' },
  meta: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  metaTime: { flex: 1 },
  toggle: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    paddingHorizontal: spacing.sm,
    borderRadius: radii.pill,
  },
  togglePressed: { backgroundColor: colors.surfaceMuted },
  toggleText: { fontWeight: '700' },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: spacing.md,
  },
  divider: {
    height: 1,
    backgroundColor: colors.border,
    marginVertical: spacing.xs,
  },
  hourlyList: { gap: spacing.md, alignItems: 'stretch' },
  hourlySlot: { alignItems: 'center', gap: spacing.xs, minWidth: 44 },
  hourlySlotEmphasized: {
    borderRadius: radii.md,
    borderWidth: 2,
    borderColor: colors.primary,
    paddingHorizontal: spacing.xs,
  },
  dateMarker: {
    justifyContent: 'center',
    paddingHorizontal: spacing.sm,
    borderLeftWidth: 1,
    borderLeftColor: colors.border,
  },
  dailyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    minHeight: 32,
  },
  dailyDate: { flexDirection: 'row', alignItems: 'baseline', gap: spacing.xs, width: 72 },
  dailyWeekday: { fontWeight: '700' },
  dailyIcons: { flexDirection: 'row', gap: spacing.xs },
  dailyTrack: { flex: 1, height: 4, borderRadius: radii.pill, backgroundColor: colors.surfaceMuted },
  dailyBar: { position: 'absolute', top: 0, bottom: 0, minWidth: 4, borderRadius: radii.pill, backgroundColor: colors.primary },
  dailyTemp: { minWidth: 32, textAlign: 'right' },
  attribution: { textAlign: 'center' },
});
