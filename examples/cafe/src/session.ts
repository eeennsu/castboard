import { createMMKV } from 'react-native-mmkv';
import { z } from 'zod';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

import { isUnauthorized, requestJson } from './api';

export const storage = createMMKV();
export const SESSION_KEY = 'session';

const sessionSchema = z.object({
  accountId: z.string(),
  accessToken: z.string(),
  refreshToken: z.string(),
  refreshExpiresAt: z.number(),
});
export type Session = z.infer<typeof sessionSchema>;

export const sessionStateSchema = z.object({ session: sessionSchema.nullable() });
type SessionState = z.infer<typeof sessionStateSchema>;

let isFrozen = false;

// 저장소를 직접 바꾼 뒤 재시작할 때까지, 스토어에 남은 옛 계정이 저장되거나 재발급되지 않게 한다
export const freezeSession = () => {
  isFrozen = true;
};
export const unfreezeSession = () => {
  isFrozen = false;
};

export const useSession = create<SessionState>()(
  persist((): SessionState => ({ session: null }), {
    name: SESSION_KEY,
    storage: createJSONStorage(() => ({
      getItem: (key) => storage.getString(key) ?? null,
      setItem: (key, value) => {
        if (!isFrozen) storage.set(key, value);
      },
      removeItem: (key) => {
        if (!isFrozen) storage.remove(key);
      },
    })),
    merge: (saved, initial) => sessionStateSchema.safeParse(saved).data ?? initial,
  }),
);

const requestSession = (path: string, body: Record<string, string>) =>
  requestJson(path, sessionSchema, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });

export const login = async (email: string, password: string) => {
  const session = await requestSession('/login', { email, password });
  useSession.setState({ session });
};

export const logout = () => useSession.setState({ session: null });

const replaceSession = async (refreshToken: string) => {
  // 기다리는 동안 다른 계정으로 로그인했으면 늦게 온 응답을 버린다
  const isCurrent = () => useSession.getState().session?.refreshToken === refreshToken;
  try {
    const session = await requestSession('/refresh', { refreshToken });
    if (isCurrent()) useSession.setState({ session });
  } catch (error) {
    if (!isUnauthorized(error)) throw error;
    if (isCurrent()) logout();
  }
};

let pending: { refreshToken: string; promise: Promise<void> } | null = null;

// 지금 로그인의 재발급만 돌려준다. 앞 계정의 것을 기다리면 그 실패까지 떠안는다
export const pendingRefresh = () =>
  pending && pending.refreshToken === useSession.getState().session?.refreshToken
    ? pending.promise
    : null;

const startRefresh = (refreshToken: string) => {
  const promise = replaceSession(refreshToken).finally(() => {
    if (pending?.promise === promise) pending = null;
  });
  pending = { refreshToken, promise };
  return promise;
};

export const refresh = async () => {
  const { session } = useSession.getState();
  if (isFrozen || !session) return;
  await (pendingRefresh() ?? startRefresh(session.refreshToken));
};
