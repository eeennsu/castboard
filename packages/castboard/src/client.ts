import { DevSettings, Platform } from 'react-native';

import {
  APP_PATH,
  appCommandSchema,
  CLOSE_REPLACED,
  parseMessage,
  PORT,
  type AppCommand,
  type AppMessage,
  type Json,
  type Login,
} from './protocol';

export type { Json, Login } from './protocol';

export type CastboardOptions = {
  app: string;
  env: string | undefined;
  allowedEnvs: readonly string[];
  device: { id: string; name: string };
  session: {
    read: () => Login | null | Promise<Login | null>;
    apply: (data: Json | null) => void | Promise<void>;
    subscribe: (onChange: () => void) => () => void;
  };
};

const RETRY_MS = 3_000;
// Hermes에 crypto.randomUUID가 없다
const BOOT_ID = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;

// console.warn·error는 화면에 상자를 띄운다
const say = (line: string) => console.info(`castboard: ${line}`);

// 앱이 만든 message에는 토큰이 있을 수 있어 이름만 쓴다
const nameOf = (error: unknown) => (error instanceof Error ? error.name : typeof error);

// 앱의 코드는 동기로 던질 수도, Promise로 거절될 수도 있다
const guard = async (label: string, run: () => unknown) => {
  try {
    await run();
  } catch (error) {
    say(`${label} 실패했다 (${nameOf(error)})`);
  }
};

// 안드로이드 실기기의 127.0.0.1은 adb reverse가 PC로 잇는다
const getHost = () => {
  if (Platform.OS !== 'android') return '127.0.0.1';
  const { Fingerprint } = Platform.constants;
  // RN이 Metro 주소를 고를 때 에뮬레이터를 가려내는 기준과 같다
  const isEmulator = Fingerprint.includes('generic') || Fingerprint.startsWith('google/sdk_gphone');
  return isEmulator ? '10.0.2.2' : '127.0.0.1';
};

const openConnection = ({ app, env, device, session }: CastboardOptions & { env: string }) => {
  const platform = Platform.OS === 'android' ? 'android' : 'ios';
  const host = getHost();
  let current: WebSocket | undefined;
  let greeted: WebSocket | undefined;
  let retryTimer: ReturnType<typeof setTimeout> | undefined;
  let queue = Promise.resolve();
  let hasReadFailed = false;

  const isLive = (socket: WebSocket) => socket === current && socket.readyState === WebSocket.OPEN;

  const send = (socket: WebSocket, message: AppMessage) => {
    if (isLive(socket)) socket.send(JSON.stringify(message));
  };

  const report = async (socket: WebSocket): Promise<Login | null> => {
    const login = await session.read();
    if (greeted === socket) {
      send(socket, { type: 'login', login });
    } else {
      send(socket, { type: 'hello', app, env, bootId: BOOT_ID, platform, device, login });
      greeted = socket;
    }
    return login;
  };

  const sync = async (socket: WebSocket) => {
    // 새 소켓은 열릴 때 스스로 읽는다
    if (!isLive(socket)) return;
    try {
      await report(socket);
      hasReadFailed = false;
    } catch (error) {
      if (!isLive(socket)) return;
      if (!hasReadFailed) say(`앱의 read가 실패했다 (${nameOf(error)})`);
      hasReadFailed = true;
      if (greeted !== socket) socket.close();
    }
  };

  const applyLogin = async (
    socket: WebSocket,
    { accountId, data }: Extract<AppCommand, { type: 'apply' }>,
  ) => {
    if (!isLive(socket)) return;
    let login: Login | null;
    try {
      login = await report(socket);
    } catch (error) {
      const reason = `앱의 read가 실패했다(${nameOf(error)})`;
      return send(socket, { type: 'applyFailed', reason });
    }
    // 새 토큰을 서버에 못 보낸 채 지우면 카드에 죽은 토큰만 남는다
    if (!isLive(socket)) return;
    // 같은 계정이면 서버가 보낸 토큰이 방금 재발급받은 것보다 낡았을 수 있다
    if ((login?.accountId ?? null) !== accountId) {
      try {
        await session.apply(data);
      } catch (error) {
        const reason = `앱의 apply가 실패했다(${nameOf(error)})`;
        return send(socket, { type: 'applyFailed', reason });
      }
    }
    // 그 사이 정리됐어도 재시작한다. 메모리에 남은 옛 계정이 새 저장소에 섞여 쓰일 수 있다
    DevSettings.reload();
  };

  // 느린 read가 뒤의 로그인을 덮지 않게 한 줄로 세운다
  const enqueue = (task: () => Promise<void>) => {
    queue = queue.then(() => guard('맡은 일이', task));
  };

  const connect = () => {
    const socket = new WebSocket(`ws://${host}:${PORT}${APP_PATH}`);
    current = socket;
    socket.onopen = () => {
      // 안드로이드는 연결 중인 소켓의 close를 무시해, 정리한 소켓이 늦게 열릴 수 있다
      if (socket !== current) return socket.close();
      enqueue(() => sync(socket));
    };
    socket.onmessage = ({ data }) => {
      if (socket !== current) return;
      const message = parseMessage(appCommandSchema, String(data));
      if (!message.ok) return say('서버가 보낸 메시지를 읽지 못했다');
      const command = message.value;
      if (command.type === 'error') {
        // 거절된 것이 hello일 수 있다. 이미 인사한 연결의 hello는 서버가 login으로 다룬다
        greeted = undefined;
        return say(`서버가 메시지를 받지 않았다 (${command.reason})`);
      }
      enqueue(() => applyLogin(socket, command));
    };
    socket.onclose = ({ code }) => {
      if (socket !== current) return;
      current = undefined;
      if (code === CLOSE_REPLACED) {
        return say('같은 device.id를 쓰는 다른 기기가 연결돼 멈춘다');
      }
      retryTimer = setTimeout(connect, RETRY_MS);
    };
  };

  let unsubscribe: (() => void) | undefined;
  connect();
  void guard('앱의 subscribe가', () => {
    unsubscribe = session.subscribe(() => {
      const socket = current;
      if (socket) enqueue(() => sync(socket));
    });
    return unsubscribe;
  });

  return () => {
    clearTimeout(retryTimer);
    const socket = current;
    current = undefined;
    socket?.close();
    void guard('앱의 구독 해제가', () => unsubscribe?.());
  };
};

let dispose: (() => void) | undefined;

export const connectCastboard = (options: CastboardOptions): void => {
  dispose?.();
  dispose = undefined;
  if (!__DEV__) return;
  const { env, allowedEnvs } = options;
  if (env === undefined || !allowedEnvs.includes(env)) {
    return say(`허용한 서버 환경이 아니라 켜지 않는다 (env: ${env})`);
  }
  dispose = openConnection({ ...options, env });
};
