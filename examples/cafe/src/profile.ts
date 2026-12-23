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

const requestProfile = async () => {
  const { session } = useSession.getState();
  // 재발급이 거절되면 로그아웃돼 있다
  if (!session) throw new ApiError(401);
  return requestJson('/me', profileSchema, {
    headers: { authorization: `Bearer ${session.accessToken}` },
  });
};

export const fetchProfile = async () => {
  await pendingRefresh();
  try {
    return await requestProfile();
  } catch (error) {
    if (!isUnauthorized(error)) throw error;
    await refresh();
    return requestProfile();
  }
};
