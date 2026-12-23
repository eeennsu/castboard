import { z } from 'zod';

import { ApiError, isUnauthorized, requestJson } from './api';
import { pendingRefresh, refresh, useSession } from './session';

const profileSchema = z.object({
  name: z.string(),
  label: z.string(),
  points: z.number(),
  coupons: z.number(),
  orders: z.array(
    z.object({ id: z.string(), menu: z.string(), price: z.number(), orderedAt: z.string() }),
  ),
});
export type Profile = z.infer<typeof profileSchema>;

const currentAccountId = () => useSession.getState().session?.accountId;

const requestProfile = async (accountId: string | undefined) => {
  const { session } = useSession.getState();
  // 기다리는 동안 로그아웃했거나 다른 계정으로 로그인했다
  if (!session || session.accountId !== accountId) throw new ApiError(401);
  return requestJson('/me', profileSchema, {
    headers: { authorization: `Bearer ${session.accessToken}` },
  });
};

export const fetchProfile = async () => {
  const accountId = currentAccountId();
  await pendingRefresh();
  try {
    return await requestProfile(accountId);
  } catch (error) {
    if (!isUnauthorized(error) || currentAccountId() !== accountId) throw error;
    await refresh();
    return requestProfile(accountId);
  }
};
