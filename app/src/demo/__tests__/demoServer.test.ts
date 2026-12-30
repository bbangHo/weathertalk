import { createApiClient } from '@/api/client';
import { createApiEvents } from '@/api/events';
import type { PostDetail, PostPage } from '@/community/types';
import type { HomeView } from '@/home/types';

import { createDemoServer, DEMO_CURRENT_ID } from '../demoServer';

function demoApi(now?: number) {
  let tokens = {
    accessToken: 'demo-access',
    accessTokenExpiresAt: '',
    refreshToken: 'demo-refresh',
    refreshTokenExpiresAt: '',
  };
  return createApiClient({
    baseUrl: 'https://example.invalid',
    session: { getTokens: () => tokens, saveTokens: async (next) => void (tokens = next), expire: async () => {} },
    getDeviceCredential: async () => null,
    events: createApiEvents(),
    fetchFn: createDemoServer(now).fetch,
  });
}

describe('데모 가짜 서버', () => {
  it('홈은 모든 섹션이 채워지고, 체감은 동네 체감 기준이되 회원 내 그룹만 내 기록에 맞춰 한 단계 춥다', async () => {
    const home = await demoApi().get<HomeView>('/api/v1/home');
    expect(home.neighborhood).toMatchObject({ id: DEMO_CURRENT_ID, eupmyeondongName: '역삼1동', current: true });
    for (const key of [
      'currentWeather',
      'hourlyForecast',
      'dailyForecast',
      'sensitivityFeelings',
      'outfit',
      'yesterdayComparison',
      'popularPosts',
      'divergence',
      'fieldReports',
    ] as const) {
      expect(home[key]?.status).toBe('OK');
    }
    const mine = home.personal.highlightedGroup;
    expect(home.personal.personalOffset).toBe(-1);
    for (const group of home.sensitivityFeelings.data!.groups) {
      expect(group.source).toBe(group.temperatureSensitivity === mine ? 'FEELING_MAPPING' : 'NEIGHBORHOOD_FEELING');
    }
    expect(home.divergence.data!.axes.some((axis) => axis.badge)).toBe(true);
  });

  it('스토어 캡처 시각(12/30 14:10)의 체질별 값은 위에서 아래로 덜 추움 → 더 추움이고 옷차림도 내 줄을 따른다', async () => {
    const home = await demoApi(Date.parse('2026-12-30T14:10:00+09:00')).get<HomeView>('/api/v1/home');
    expect(home.sensitivityFeelings.data!.groups.map((g) => g.temperatureTag)).toEqual(['JUST_RIGHT', 'COLD', 'VERY_COLD']);
    expect(home.personal.highlightedGroup).toBe('NORMAL');
    expect(home.outfit.data!.temperatureLevel).toBe(2);
  });

  it('피드는 페이지로 나뉘고, 쓰기는 메모리에만 반영된다', async () => {
    const api = demoApi();
    const path = `/api/v1/community/neighborhoods/${DEMO_CURRENT_ID}/posts`;
    const first = await api.get<PostPage>(path, { query: { size: 10 } });
    expect(first.items).toHaveLength(10);
    expect(new Set(first.items.map((p) => p.author.nickname)).size).toBeGreaterThan(5);
    const second = await api.get<PostPage>(path, { query: { size: 10, cursor: first.nextCursor } });
    expect(second.nextCursor).toBeNull();

    const target = first.items[0];
    await api.put(`/api/v1/community/posts/${target.postId}/like`, { liked: true });
    await api.post(
      `/api/v1/community/posts/${target.postId}/comments`,
      { body: '데모 댓글' },
      { idempotencyKey: 'k1' },
    );
    const detail = await api.get<PostDetail>(`/api/v1/community/posts/${target.postId}`);
    expect(detail.post).toMatchObject({ likedByViewer: true, likeCount: target.likeCount + 1 });
    expect(detail.comments.items.at(-1)).toMatchObject({ body: '데모 댓글', mine: true });

    const { postId } = await api.post<{ postId: string }>(
      '/api/v1/community/posts',
      { body: '새 글', imageIds: [], feelingRecordId: null, neighborhoodId: DEMO_CURRENT_ID },
      { idempotencyKey: 'k2' },
    );
    expect((await api.get<PostPage>(path)).items[0].postId).toBe(postId);
  });

  it('현재 동네는 좌표 없이 동네 ID로 바꾸고, 데모에 없는 동네는 거부한다', async () => {
    const api = demoApi();
    const path = '/api/v1/members/me/current-neighborhood';
    await expect(api.put(path, { neighborhoodId: DEMO_CURRENT_ID })).resolves.toMatchObject({
      neighborhood: { id: DEMO_CURRENT_ID },
    });
    await expect(api.put(path, { neighborhoodId: '0000000000' })).rejects.toMatchObject({
      code: 'CURRENT_NEIGHBORHOOD_UNVERIFIED',
    });
    await expect(api.post('/api/v1/neighborhoods/locate', { latitude: 37.5, longitude: 127 })).rejects.toMatchObject({
      code: 'DEMO_NOT_SUPPORTED',
    });
  });

  it('모르는 요청은 오류로 답한다', async () => {
    await expect(demoApi().get('/api/v1/unknown')).rejects.toMatchObject({ code: 'DEMO_NOT_SUPPORTED' });
  });
});
