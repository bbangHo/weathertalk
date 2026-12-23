// 차단한 이웃. GPS 동네 조회는 로그인 정보 없이 보내 서버가 거르지 못하므로, 목록은 앱에서 닉네임(중복 없음)으로 한 번 더 거른다.
import { useQuery } from '@tanstack/react-query';

import { api } from '@/api';
import { queryKeys } from '@/query/queryKeys';
import { useSession } from '@/session/useSession';

import { fetchBlocks } from './api';

export function useBlocks(wanted = true) {
  const isMember = useSession().status === 'member';
  return useQuery({ queryKey: queryKeys.me.blocks(), queryFn: () => fetchBlocks(api), enabled: isMember && wanted });
}

export function useVisiblePosts<T extends { author: { nickname: string }; mine?: boolean | null }>(posts: T[]): T[] {
  const blocked = new Set(useBlocks(posts.length > 0).data?.items.map((item) => item.nickname));
  return blocked.size === 0 ? posts : posts.filter((post) => !blocked.has(post.author.nickname));
}
