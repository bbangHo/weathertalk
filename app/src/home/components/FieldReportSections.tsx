// SCR-01 3번 예보 vs 주민 차이 배지 · 6번 현장 제보 현황 (07 SCR-01, §1.2, §1.5, §7.3, 03 FR-WEA-05·12, BR-WEA-19)
// 배지는 weather가 표시하라고 한 축(badge=true)만, 받은 축·값·근거 시각 그대로 보여준다. 다수 의견도 weather 값이다.
import { router } from 'expo-router';
import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { AppText, Button, SectionState } from '@/components/ui';
import {
  AXES,
  AXIS_LABEL,
  divergenceBasisText,
  divergenceText,
  KIND_LABEL,
  NOT_CURRENT_REPORT,
} from '@/fieldReport/labels';
import type { AxisDivergence, AxisStatus, DivergenceAxis, FieldReportAxis, FieldReportStatus } from '@/fieldReport/types';
import type { ViewingKind } from '@/neighborhood/viewingStore';
import { routes } from '@/navigation/routes';
import { colors, fieldReportColors, radii, spacing } from '@/theme';

import { uiStatus } from '../hourly';
import type { HomeView } from '../types';

import { Card } from './WeatherSections';

type Retry = () => void | Promise<unknown>;

/** 배지 축(강수·하늘·대기)이 현장 제보의 어느 줄(하늘·강수 / 대기)에 붙는지 */
const BADGE_ROW: Record<DivergenceAxis, FieldReportAxis> = {
  PRECIPITATION: 'SKY_PRECIPITATION',
  SKY: 'SKY_PRECIPITATION',
  AIR: 'AIR',
};

function badgesOf(home: HomeView): AxisDivergence[] {
  const section = home.divergence;
  return section.status === 'OK' ? (section.data?.axes ?? []).filter((axis) => axis.badge) : [];
}

/** 예보 vs 주민 차이 한 줄. 근거(기준 시각·주민 수)는 화면에서 빼고 읽어 주기에만 넣는다. */
function DivergenceLine({ axis }: { axis: AxisDivergence }) {
  const text = divergenceText(axis);
  return (
    <View
      style={styles.badge}
      testID={`divergence-${axis.axis}`}
      accessibilityRole="summary"
      accessibilityLabel={`${text}. ${divergenceBasisText(axis)}`}
    >
      <View style={styles.dot} />
      <AppText variant="caption" style={styles.badgeLabel}>
        {text}
      </AppText>
    </View>
  );
}

/** 비교를 불러오지 못했을 때만 카드 안에 다시 시도를 보여준다(현재 날씨 실패로 조회하지 않은 경우는 그 섹션이 이미 보여준다). */
export function DivergenceBadges({ home, onRetry }: { home: HomeView; onRetry: Retry }) {
  const section = home.divergence;
  if (section.status !== 'FAILED' || section.failure === 'PREREQUISITE_FAILED') {
    return null;
  }
  return (
    <View testID="divergence-failed">
      <SectionState status="failed" failedMessage="예보와 주민 제보 비교를 불러오지 못했어요" onRetry={onRetry} />
    </View>
  );
}

function axisSummary(axis: AxisStatus): string {
  if (axis.reporterCount === 0) {
    return '아직 제보가 없어요';
  }
  return axis.counts.map((count) => `${KIND_LABEL[count.kind]} ${count.reporterCount}명`).join(' · ');
}

/** 종류별 제보 수의 비율(장식: 수는 위 글자가 말한다) */
function AxisBar({ axis }: { axis: AxisStatus }) {
  return (
    <View style={styles.bar} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {axis.counts.map((count) =>
        count.reporterCount > 0 ? (
          <View
            key={count.kind}
            style={[styles.barPart, { flex: count.reporterCount, backgroundColor: fieldReportColors[count.kind] }]}
          />
        ) : null,
      )}
    </View>
  );
}

function StatusBody({ status, badges }: { status: FieldReportStatus; badges: AxisDivergence[] }) {
  return (
    <View style={styles.body} testID={badges.length > 0 ? 'divergence-badges' : undefined}>
      {AXES.map((axisName) => {
        const axis = status.axes.find((item) => item.axis === axisName);
        const mine = status.myReports.find((report) => report.axis === axisName && !report.canceledAt);
        const rowBadges = badges.filter((badge) => BADGE_ROW[badge.axis] === axisName);
        return (
          <View key={axisName} style={styles.row} testID={`field-axis-${axisName}`}>
            <AppText tone="secondary" style={styles.axisLabel}>
              {AXIS_LABEL[axisName]}
            </AppText>
            <View style={styles.axisBody}>
              <AppText variant="bodyStrong">{axis ? axisSummary(axis) : '정보 없음'}</AppText>
              {axis && axis.reporterCount > 0 ? <AxisBar axis={axis} /> : null}
              {rowBadges.map((badge) => (
                <DivergenceLine key={badge.axis} axis={badge} />
              ))}
              {mine ? <AppText variant="caption" tone="secondary">{`내 제보: ${KIND_LABEL[mine.kind]}`}</AppText> : null}
            </View>
          </View>
        );
      })}
    </View>
  );
}

export function FieldReportSection({
  home,
  viewingKind,
  emphasized,
  onRetry,
  children,
}: {
  home: HomeView;
  viewingKind: ViewingKind;
  /** 카드 안 현황 아래에 붙일 내용(예보 vs 주민 비교 실패 안내) */
  children?: ReactNode;
  /** 현장 제보 강수 알림으로 들어왔다(07 §7.3) — 현재 동네면 "나도 제보하기"를 강조한다 */
  emphasized: boolean;
  onRetry: Retry;
}) {
  const section = home.fieldReports;
  const isCurrent = viewingKind === 'current';
  const strong = emphasized && isCurrent;
  const badges = badgesOf(home);
  const empty = uiStatus(section) === 'empty';
  const reportButton = (
    <Button
      title={strong ? '나도 제보하기' : '지금 날씨 제보하기'}
      variant={strong || empty ? 'primary' : 'secondary'}
      disabled={!isCurrent}
      onPress={() => router.push(routes.fieldReport())}
      testID={strong ? 'field-report-button-emphasized' : 'field-report-button'}
    />
  );
  return (
    <Card title="주민 현장 제보" testID="section-field-reports" emphasized={emphasized}>
      <SectionState
        status={uiStatus(section)}
        // 넛지(긍정 프레이밍·첫 기여의 가치): 제보할 수 있는 현재 동네면 빈 상태를 '첫 제보' 기회로 알린다. 숫자는 지어내지 않는다.
        emptyMessage={isCurrent ? '아직 제보가 없어요. 첫 제보를 남기면 이웃이 바로 볼 수 있어요' : '아직 이 동네 현장 제보가 없어요'}
        icon="megaphone-outline"
        plain
        // 제보할 수 없는 동네면 꺼진 버튼 대신 동네를 바꾸는 행동을 권한다
        emptyAction={
          isCurrent ? (
            reportButton
          ) : (
            <Button title="동네 바꾸기" variant="secondary" onPress={() => router.push(routes.neighborhoodSwitch())} />
          )
        }
        onRetry={onRetry}
      >
        {section.data ? <StatusBody status={section.data} badges={badges} /> : null}
      </SectionState>
      {/* 현황을 못 받아도(실패·빈 상태) 서버가 표시하라고 한 차이는 따로 보여준다 */}
      {!section.data && badges.length > 0 ? (
        <View style={styles.looseBadges} testID="divergence-badges">
          {badges.map((badge) => (
            <DivergenceLine key={badge.axis} axis={badge} />
          ))}
        </View>
      ) : null}
      {children}
      {empty ? null : reportButton}
      {!isCurrent ? (
        <AppText variant="caption" tone="secondary">
          {NOT_CURRENT_REPORT}
        </AppText>
      ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  // C+: 주황 상자 대신 현장 제보 카드 안에 빨간 점 + 한 줄
  // 시안: 이름표(왼쪽 고정 폭) | 종류별 수(굵게) · 빨간 점 차이 한 줄
  badge: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  dot: { width: 4, height: 4, borderRadius: radii.pill, backgroundColor: colors.danger },
  badgeLabel: { flex: 1, color: colors.danger },
  body: { gap: spacing.lg },
  row: { flexDirection: 'row', gap: spacing.md },
  axisLabel: { width: 64 },
  axisBody: { flex: 1, gap: spacing.xs },
  bar: { flexDirection: 'row', gap: spacing.xs, height: spacing.sm },
  barPart: { borderRadius: radii.pill },
  looseBadges: { gap: spacing.xs },
});
