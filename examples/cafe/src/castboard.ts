import { connectCastboard } from 'castboard';
import * as Device from 'expo-device';
import { z } from 'zod';

import { config } from './config';
import {
  freezeSession,
  pendingRefresh,
  SESSION_KEY,
  sessionStateSchema,
  storage,
  unfreezeSession,
} from './session';

const DEVICE_ID_KEY = 'castboard.deviceId';

// zustand persist가 저장하는 모양이다
const savedSchema = z.object({ state: sessionStateSchema });

// 읽을 수 없는 글이면 스토어도 로그아웃으로 켜진다
const parseSaved = (text: string) => {
  try {
    return savedSchema.parse(JSON.parse(text)).state.session;
  } catch {
    return null;
  }
};

const getDeviceId = () => {
  const saved = storage.getString(DEVICE_ID_KEY);
  if (saved) return saved;
  // Hermes에 crypto.randomUUID가 없다
  const id = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
  storage.set(DEVICE_ID_KEY, id);
  return id;
};

connectCastboard({
  app: 'cafe',
  env: config.mode,
  allowedEnvs: ['development'],
  device: {
    id: getDeviceId(),
    name: Device.deviceName ?? Device.modelName ?? '이름 없는 기기',
  },
  session: {
    read: async () => {
      // 재발급 중에 재시작하면 새 토큰을 잃고, 카드에는 서버가 이미 무효로 만든 토큰이 남을 수 있다
      await pendingRefresh()?.catch(() => undefined);
      const data = storage.getString(SESSION_KEY);
      if (data === undefined) return null;
      const session = parseSaved(data);
      if (!session) return null;
      return { accountId: session.accountId, expiresAt: session.refreshExpiresAt, data };
    },
    // 스토어를 바꾸지 않고 저장소에 바로 쓴다. 새 로그인은 재시작한 앱이 읽는다
    apply: (data) => {
      if (data !== null && typeof data !== 'string') throw new TypeError('data가 글이 아니다');
      freezeSession();
      try {
        if (data === null) storage.remove(SESSION_KEY);
        else storage.set(SESSION_KEY, data);
      } catch (error) {
        unfreezeSession();
        throw error;
      }
    },
    subscribe: (onChange) => {
      const listener = storage.addOnValueChangedListener((key) => {
        if (key === SESSION_KEY) onChange();
      });
      return () => listener.remove();
    },
  },
});
