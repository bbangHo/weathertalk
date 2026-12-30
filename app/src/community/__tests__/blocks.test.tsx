// 서버가 거를 수 없는 조회(GPS 동네)에서도 차단한 이웃의 글이 빠진다.
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react-native';
import { Text } from 'react-native';

import { api } from '@/api';

import { useVisiblePosts } from '../blocks';

jest.mock('@/session/useSession', () => ({ useSession: () => ({ status: 'member' }) }));

function Names() {
  const posts = useVisiblePosts([{ author: { nickname: '차단됨' } }, { author: { nickname: '이웃' } }]);
  return <Text>{posts.map((post) => post.author.nickname).join(',')}</Text>;
}

it('차단한 닉네임의 글은 빼고 보여준다', async () => {
  jest.spyOn(api, 'get').mockResolvedValue({ items: [{ blockId: 'b1', nickname: '차단됨' }] } as never);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  render(
    <QueryClientProvider client={client}>
      <Names />
    </QueryClientProvider>,
  );
  await waitFor(() => expect(screen.getByText('이웃')).toBeTruthy());
});
