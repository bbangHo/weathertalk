// 기기 안 동네 판정 속성 기반 테스트 (fast-check). 예시 기반 테스트는 localNeighborhood.test.ts.
// 근거: docs/to-be/02-neighborhood.md:281, ADR 0016 —
//   가장 가까운 대표점(cm 반올림 비교), 거리가 같으면 코드가 작은 동네, 최근접 거리가 max-nearest-distance(20000m)를 넘으면 판정 불가.
//   좌표 형식 오류는 판정 불가(02-neighborhood.md:111 실패 조건). 잘못된 좌표 = NaN·무한대, |위도| > 90, |경도| > 180.
// 서버(Java)와의 판정 일치는 검사하지 않는다 — 서버는 2026-11-25(3433775)부터 좌표 판정을 하지 않는다.
import * as fc from 'fast-check';

import { overrideAppParams, resetAppParams } from '@/config/appParams';

import { distanceMeters, locateLocally } from '../localNeighborhood';
import points from '../neighborhoodPoints.json';

type Row = [code: string, sigungu: number, eupmyeondong: string, latE5: number, lonE5: number];
const rows = (points as unknown as { rows: Row[] }).rows;
const byCode = new Map(rows.map((row) => [row[0], row]));

const cmTo = (lat: number, lon: number, row: Row) => Math.round(distanceMeters(lat, lon, row[3] / 1e5, row[4] / 1e5) * 100);

const latitude = fc.double({ min: -90, max: 90, noNaN: true });
const longitude = fc.double({ min: -180, max: 180, noNaN: true });
const rowIndex = fc.integer({ min: 0, max: rows.length - 1 });
const tinyOffset = fc.double({ min: -2e-5, max: 2e-5, noNaN: true });

// 경계값을 섞는다: 국내 일대 아무 점(바다 포함), 대표점 바로 위, 대표점 근처, 이웃한 두 대표점의 한가운데(거리 동률 근처)
const koreaCoords = fc.oneof(
  fc.tuple(fc.double({ min: 32.5, max: 39, noNaN: true }), fc.double({ min: 123.5, max: 132, noNaN: true })),
  rowIndex.map((i): [number, number] => [rows[i][3] / 1e5, rows[i][4] / 1e5]),
  fc.tuple(rowIndex, tinyOffset, tinyOffset).map(([i, dLat, dLon]): [number, number] => [rows[i][3] / 1e5 + dLat, rows[i][4] / 1e5 + dLon]),
  fc.integer({ min: 0, max: rows.length - 2 }).map((i): [number, number] => [
    (rows[i][3] + rows[i + 1][3]) / 2e5,
    (rows[i][4] + rows[i + 1][4]) / 2e5,
  ]),
);

let ties = 0;

afterEach(() => resetAppParams());
afterAll(() => console.log(`거리 동률(cm)이 생긴 입력 수: ${ties}`));

/** 판정 결과가 정책을 지키는지: 더 가까운 대표점이 없고, 같은 거리면 코드가 가장 작고, 최대 거리 안이다. 판정 불가면 모든 대표점이 최대 거리 밖이다. */
function assertNearestRule(lat: number, lon: number, maxMeters: number) {
  const result = locateLocally(lat, lon);
  const cms = rows.map((row) => cmTo(lat, lon, row));
  const nearestCm = Math.min(...cms);
  if (result === null) {
    expect(nearestCm).toBeGreaterThan(maxMeters * 100);
    return;
  }
  const chosenCm = cmTo(lat, lon, byCode.get(result.id)!);
  expect(chosenCm).toBeLessThanOrEqual(maxMeters * 100);
  expect(chosenCm).toBe(nearestCm); // 더 가까운 대표점이 없다
  const sameDistance = rows.filter((_, i) => cms[i] === chosenCm).map((row) => row[0]);
  if (sameDistance.length > 1) ties++;
  expect(sameDistance.every((code) => code >= result.id)).toBe(true); // 같은 거리면 코드가 가장 작다
}

describe('기기 안 동네 판정 — 속성', () => {
  it('고른 동네보다 가까운 대표점이 없고, 거리가 같으면 코드가 작은 동네, 20km 밖이면 판정 불가 (02-neighborhood.md:281)', () => {
    fc.assert(
      fc.property(koreaCoords, ([lat, lon]) => assertNearestRule(lat, lon, 20000)),
      { numRuns: 500 },
    );
  });

  it('최대 거리 바로 안·바로 밖에서 판정이 갈린다 (02-neighborhood.md:281 "넘으면 판정 불가")', () => {
    fc.assert(
      fc.property(koreaCoords, fc.integer({ min: 0, max: 1 }), ([lat, lon], step) => {
        const nearestCm = Math.min(...rows.map((row) => cmTo(lat, lon, row)));
        // 최근접 거리를 미터로 내림한 값과 그 +1m. 대표점 바로 위(0cm)면 최대 거리 0m와 같아 "넘지 않음"(판정)이 된다.
        const maxMeters = Math.floor(nearestCm / 100) + step;
        overrideAppParams({ maxNearestDistanceMeters: maxMeters });
        expect(locateLocally(lat, lon) === null).toBe(nearestCm > maxMeters * 100);
        assertNearestRule(lat, lon, maxMeters);
      }),
      { numRuns: 200 },
    );
  });

  it('잘못된 좌표(NaN·무한대, |위도| > 90, |경도| > 180)는 판정 불가', () => {
    const bad = fc.constantFrom(Number.NaN, Infinity, -Infinity);
    const invalid = fc.oneof(
      fc.tuple(bad, longitude),
      fc.tuple(latitude, bad),
      fc.tuple(fc.oneof(fc.double({ min: 90, max: 1e9, minExcluded: true, noNaN: true }), fc.double({ min: -1e9, max: -90, maxExcluded: true, noNaN: true })), longitude),
      fc.tuple(latitude, fc.oneof(fc.double({ min: 180, max: 1e9, minExcluded: true, noNaN: true }), fc.double({ min: -1e9, max: -180, maxExcluded: true, noNaN: true }))),
      // 범위 밖이지만 구면에서는 국내 대표점과 같은 자리인 좌표: 거리 계산만으로는 걸러지지 않아 범위 검사가 있어야 null이 된다
      rowIndex.map((i): [number, number] => [180 - rows[i][3] / 1e5, rows[i][4] / 1e5 - 180]),
      rowIndex.map((i): [number, number] => [rows[i][3] / 1e5, rows[i][4] / 1e5 + 360]),
    );
    fc.assert(
      fc.property(invalid, ([lat, lon]) => expect(locateLocally(lat, lon)).toBeNull()),
      { numRuns: 1000 },
    );
  });

  it('거리 함수: 자기 자신과 0, 대칭, 음수 아님', () => {
    fc.assert(
      fc.property(latitude, longitude, latitude, longitude, (lat1, lon1, lat2, lon2) => {
        expect(distanceMeters(lat1, lon1, lat1, lon1)).toBe(0);
        expect(distanceMeters(lat1, lon1, lat2, lon2)).toBe(distanceMeters(lat2, lon2, lat1, lon1));
        expect(distanceMeters(lat1, lon1, lat2, lon2)).toBeGreaterThanOrEqual(0);
      }),
      { numRuns: 10000 },
    );
  });
});
