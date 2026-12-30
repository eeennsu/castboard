import { afterEach, beforeEach, expect, test, vi } from 'vitest';

import { connectCastboard, type CastboardOptions } from '../src/client';
import { appMessageSchema, CLOSE_REPLACED, type AppCommand, type Login } from '../src/protocol';

type Session = CastboardOptions['session'];

const RETRY_MS = 3_000;

const native = vi.hoisted(() => ({
  platform: { OS: 'ios', constants: { Fingerprint: '' } },
  reload: vi.fn(),
}));
vi.mock('react-native', () => ({
  Platform: native.platform,
  DevSettings: { reload: native.reload },
}));

class FakeSocket {
  static OPEN = 1;
  static all: FakeSocket[] = [];

  readyState = 0;
  sent: string[] = [];
  closeCount = 0;
  onopen: (() => void) | null = null;
  onmessage: ((event: { data: unknown }) => void) | null = null;
  onclose: ((event: { code: number }) => void) | null = null;

  constructor(readonly url: string) {
    FakeSocket.all.push(this);
  }

  send(text: string) {
    if (this.readyState === 0) throw new Error('INVALID_STATE_ERR');
    this.sent.push(text);
    const message = this.messages.at(-1);
    if (message) calls.push(`send ${message.type}`);
  }

  close() {
    this.closeCount += 1;
    this.drop(1000);
  }

  get messages() {
    return this.sent.map((text) => appMessageSchema.parse(JSON.parse(text)));
  }

  open() {
    this.readyState = FakeSocket.OPEN;
    this.onopen?.();
  }

  receive(command: AppCommand) {
    this.onmessage?.({ data: JSON.stringify(command) });
  }

  drop(code = 1006) {
    if (this.readyState === 3) return;
    this.readyState = 3;
    this.onclose?.({ code });
  }
}

const loginOf = (accountId: string, token = `token-${accountId}`): Login => ({
  accountId,
  expiresAt: null,
  data: { token },
});
const applyOf = (accountId: string): AppCommand => ({
  type: 'apply',
  accountId,
  data: { token: `token-${accountId}` },
});
const failedWith = (reason: string) => ({ type: 'applyFailed', reason });

const calls: string[] = [];
const rejections: unknown[] = [];
const onRejection = (reason: unknown) => rejections.push(reason);
const unsubscribe = vi.fn<() => void>();
const read = vi.fn<Session['read']>();
const apply = vi.fn<Session['apply']>();
const subscribe = vi.fn<Session['subscribe']>();
const info = vi.spyOn(console, 'info');
const warn = vi.spyOn(console, 'warn');
const consoleError = vi.spyOn(console, 'error');

const flush = () => vi.advanceTimersByTimeAsync(0);

const start = (options: Partial<CastboardOptions> = {}) =>
  connectCastboard({
    app: 'cafe',
    env: 'development',
    allowedEnvs: ['development'],
    device: { id: 'd1', name: 'iPhone' },
    session: { read, apply, subscribe },
    ...options,
  });

const socketAt = (index: number) => {
  const socket = FakeSocket.all[index];
  if (!socket) throw new Error(`${index}번째 소켓이 없다`);
  return socket;
};

const openAt = async (index: number) => {
  const socket = socketAt(index);
  socket.open();
  await flush();
  return socket;
};

// 앱이 로그인 변화를 알린다
const notify = (index = 0) => subscribe.mock.calls[index]?.[0]();

const deferred = <T>() => {
  let settle: { resolve: (value: T) => void; reject: (error: unknown) => void } | undefined;
  const promise = new Promise<T>((resolve, reject) => {
    settle = { resolve, reject };
  });
  return {
    promise,
    resolve: (value: T) => settle?.resolve(value),
    reject: (error: unknown) => settle?.reject(error),
  };
};

const rejectWith = (value: unknown) => {
  const { promise, reject } = deferred<void>();
  reject(value);
  return promise;
};

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('__DEV__', true);
  vi.stubGlobal('WebSocket', FakeSocket);
  native.platform.OS = 'ios';
  read.mockImplementation(() => {
    calls.push('read');
    return loginOf('a');
  });
  apply.mockImplementation(() => void calls.push('apply'));
  subscribe.mockReturnValue(unsubscribe);
  native.reload.mockImplementation(() => calls.push('reload'));
  for (const spy of [info, warn, consoleError]) spy.mockImplementation(() => undefined);
  process.on('unhandledRejection', onRejection);
});

afterEach(async () => {
  // 켜지지 않는 호출도 앞 연결을 정리한다
  vi.stubGlobal('__DEV__', false);
  start();
  vi.useRealTimers();
  // unhandledRejection은 마이크로태스크가 다 돈 뒤에 나온다
  await new Promise((resolve) => setImmediate(resolve));
  process.off('unhandledRejection', onRejection);
  const seen = {
    rejections: rejections.splice(0),
    boxes: [...warn.mock.calls, ...consoleError.mock.calls],
    output: JSON.stringify([info.mock.calls, FakeSocket.all.map(({ sent }) => sent)]),
  };
  FakeSocket.all = [];
  calls.length = 0;
  vi.resetAllMocks();
  vi.unstubAllGlobals();
  expect(seen.rejections).toEqual([]);
  expect(seen.boxes).toEqual([]);
  expect(seen.output).not.toContain('SECRET');
});

test.each([
  { name: '__DEV__가 false', isDev: false, options: {}, lines: [] },
  {
    name: 'env가 undefined',
    isDev: true,
    options: { env: undefined },
    lines: [['castboard: 허용한 서버 환경이 아니라 켜지 않는다 (env: undefined)']],
  },
  {
    name: '목록에 없는 env',
    isDev: true,
    options: { env: 'production' },
    lines: [['castboard: 허용한 서버 환경이 아니라 켜지 않는다 (env: production)']],
  },
  {
    name: '빈 목록',
    isDev: true,
    options: { allowedEnvs: [] },
    lines: [['castboard: 허용한 서버 환경이 아니라 켜지 않는다 (env: development)']],
  },
])('켜지지 않는다: $name', ({ isDev, options, lines }) => {
  vi.stubGlobal('__DEV__', isDev);
  start(options);
  expect(FakeSocket.all).toHaveLength(0);
  expect(subscribe).not.toHaveBeenCalled();
  expect(info.mock.calls).toEqual(lines);
});

test.each([
  ['ios', '', 'ws://127.0.0.1:4747/app'],
  [
    'android',
    'google/sdk_gphone64_arm64/emu64a:16/BP22/1:user/release-keys',
    'ws://10.0.2.2:4747/app',
  ],
  ['android', 'Android/generic_x86/generic:9/PSR1/1:userdebug/test-keys', 'ws://10.0.2.2:4747/app'],
  ['android', 'samsung/q4qksx/q4q:16/BP2A/1:user/release-keys', 'ws://127.0.0.1:4747/app'],
])('기기마다 주소가 다르다: %s %s', async (os, fingerprint, url) => {
  native.platform.OS = os;
  native.platform.constants = { Fingerprint: fingerprint };
  start();
  const socket = await openAt(0);
  expect(socket.url).toBe(url);
  expect(socket.messages).toMatchObject([{ type: 'hello', platform: os }]);
});

test('연결되면 지금 로그인으로 hello를 보낸다', async () => {
  start();
  const socket = await openAt(0);
  expect(socket.messages).toEqual([
    {
      type: 'hello',
      app: 'cafe',
      env: 'development',
      bootId: expect.any(String) as string,
      platform: 'ios',
      device: { id: 'd1', name: 'iPhone' },
      login: loginOf('a'),
    },
  ]);
});

test('다시 이어도 bootId가 같다', async () => {
  start();
  const first = await openAt(0);
  first.drop();
  await vi.advanceTimersByTimeAsync(RETRY_MS);
  const second = await openAt(1);
  expect(second.messages).toEqual(first.messages);
});

test('전환 명령을 순서대로 한다', async () => {
  start();
  const socket = await openAt(0);
  calls.length = 0;
  socket.receive(applyOf('b'));
  await flush();
  expect(calls).toEqual(['read', 'send login', 'apply', 'reload']);
  expect(apply).toHaveBeenCalledWith({ token: 'token-b' });
});

test('비동기 apply가 끝난 뒤에 재시작한다', async () => {
  const applying = deferred<void>();
  apply.mockReturnValue(applying.promise);
  start();
  const socket = await openAt(0);
  socket.receive(applyOf('b'));
  await flush();
  expect(native.reload).not.toHaveBeenCalled();
  applying.resolve();
  await flush();
  expect(native.reload).toHaveBeenCalledTimes(1);
});

test.each([
  [
    '동기로 던짐',
    () => {
      throw new Error('SECRET');
    },
    'Error',
  ],
  ['거절', () => Promise.reject(new TypeError('SECRET')), 'TypeError'],
  ['오류가 아닌 값', () => rejectWith('SECRET'), 'string'],
  ['null', () => rejectWith(null), 'object'],
])('apply가 실패하면 재시작하지 않는다: %s', async (_, fail, name) => {
  apply.mockImplementation(fail);
  start();
  const socket = await openAt(0);
  socket.receive(applyOf('b'));
  await flush();
  expect(socket.messages.at(-1)).toEqual(failedWith(`앱의 apply가 실패했다(${name})`));
  expect(native.reload).not.toHaveBeenCalled();
});

test.each<[string, Login | null, AppCommand]>([
  ['로그인', loginOf('a', 'new'), applyOf('a')],
  ['로그아웃', null, { type: 'apply', accountId: null, data: null }],
])('지금 계정으로 전환하면 저장소를 건드리지 않는다: %s', async (_, login, command) => {
  read.mockReturnValue(login);
  start();
  const socket = await openAt(0);
  socket.receive(command);
  await flush();
  expect(apply).not.toHaveBeenCalled();
  expect(native.reload).toHaveBeenCalledTimes(1);
});

test('명령을 받은 뒤 소켓이 끊기면 apply하지 않는다', async () => {
  start();
  const first = await openAt(0);
  const reading = deferred<Login>();
  read.mockReturnValueOnce(reading.promise);
  first.receive(applyOf('b'));
  await flush();
  first.drop();
  await vi.advanceTimersByTimeAsync(RETRY_MS);
  const second = await openAt(1);
  read.mockReturnValue(loginOf('a', 'new'));
  reading.resolve(loginOf('a', 'new'));
  await flush();
  expect(apply).not.toHaveBeenCalled();
  expect(native.reload).not.toHaveBeenCalled();
  expect(second.messages).toMatchObject([{ type: 'hello', login: loginOf('a', 'new') }]);
});

test('read가 풀릴 때 소켓이 닫히는 중이면 apply하지 않는다', async () => {
  start();
  const socket = await openAt(0);
  const reading = deferred<Login>();
  read.mockReturnValueOnce(reading.promise);
  socket.receive(applyOf('b'));
  await flush();
  // CLOSING: close 이벤트가 아직 오지 않아 지금 소켓 그대로다
  socket.readyState = 2;
  reading.resolve(loginOf('a'));
  await flush();
  expect(socket.messages).toHaveLength(1);
  expect(apply).not.toHaveBeenCalled();
  expect(native.reload).not.toHaveBeenCalled();
});

test('apply가 도는 중에 소켓만 끊겨도 성공하면 재시작한다', async () => {
  const applying = deferred<void>();
  apply.mockReturnValue(applying.promise);
  start();
  const socket = await openAt(0);
  socket.receive(applyOf('b'));
  await flush();
  socket.drop();
  applying.resolve();
  await flush();
  expect(native.reload).toHaveBeenCalledTimes(1);
});

test('apply가 도는 중에 소켓이 끊기고 실패하면 재시작 없이 다시 잇는다', async () => {
  const applying = deferred<void>();
  apply.mockReturnValue(applying.promise);
  start();
  const first = await openAt(0);
  first.receive(applyOf('b'));
  await flush();
  first.drop();
  applying.reject(new Error('SECRET'));
  await vi.advanceTimersByTimeAsync(RETRY_MS);
  const second = await openAt(1);
  expect(native.reload).not.toHaveBeenCalled();
  expect(second.messages).toMatchObject([{ type: 'hello' }]);
});

test('전환 중 read가 실패해도 다음 명령은 재시작까지 간다', async () => {
  start();
  const socket = await openAt(0);
  read.mockImplementationOnce(() => {
    throw new Error('SECRET');
  });
  socket.receive(applyOf('b'));
  socket.receive(applyOf('c'));
  await flush();
  expect(socket.messages[1]).toEqual(failedWith('앱의 read가 실패했다(Error)'));
  expect(apply.mock.calls).toEqual([[{ token: 'token-c' }]]);
  expect(native.reload).toHaveBeenCalledTimes(1);
});

test('hello용 read가 실패하면 한 번만 알리고 3초 뒤 다시 잇는다', async () => {
  read
    .mockImplementationOnce(() => {
      throw new Error('SECRET');
    })
    .mockRejectedValueOnce(new Error('SECRET'));
  start();
  const first = await openAt(0);
  expect(first.closeCount).toBe(1);
  await vi.advanceTimersByTimeAsync(RETRY_MS);
  await openAt(1);
  await vi.advanceTimersByTimeAsync(RETRY_MS);
  const third = await openAt(2);
  expect(third.messages).toMatchObject([{ type: 'hello' }]);
  expect(info.mock.calls).toEqual([['castboard: 앱의 read가 실패했다 (Error)']]);
});

test('로그인 알림의 read가 실패해도 연결은 그대로고 다음 알림을 보낸다', async () => {
  start();
  const socket = await openAt(0);
  read.mockRejectedValueOnce(new Error('SECRET')).mockReturnValue(loginOf('b'));
  notify();
  notify();
  await flush();
  expect(socket.closeCount).toBe(0);
  expect(socket.messages.slice(1)).toEqual([{ type: 'login', login: loginOf('b') }]);
  expect(info).toHaveBeenCalledTimes(1);
});

test('소켓마다 hello는 한 번이다', async () => {
  start();
  notify();
  await flush();
  const socket = await openAt(0);
  notify();
  await flush();
  expect(socket.messages.map(({ type }) => type)).toEqual(['hello', 'login']);
});

test('서버의 error를 콘솔에 남긴다', async () => {
  start();
  const socket = await openAt(0);
  socket.receive({ type: 'error', reason: 'app: 비었다' });
  expect(info.mock.calls).toEqual([['castboard: 서버가 메시지를 받지 않았다 (app: 비었다)']]);
});

test('hello가 거절되면 다음 알림이 hello를 다시 보낸다', async () => {
  read.mockReturnValueOnce(loginOf('b'));
  start();
  const socket = await openAt(0);
  socket.receive({ type: 'error', reason: 'login.accountId: 비었다' });
  notify();
  notify();
  await flush();
  expect(socket.messages).toMatchObject([
    { type: 'hello', login: loginOf('b') },
    { type: 'hello', login: loginOf('a') },
    { type: 'login', login: loginOf('a') },
  ]);
});

test.each(['SECRET', '{"type":"SECRET"}'])(
  '읽지 못한 서버 메시지는 내용 없이 알린다: %s',
  async (data) => {
    start();
    const socket = await openAt(0);
    socket.onmessage?.({ data });
    await flush();
    expect(info.mock.calls).toEqual([['castboard: 서버가 보낸 메시지를 읽지 못했다']]);
    expect(socket.messages).toHaveLength(1);
  },
);

test('느린 read가 뒤 로그인을 덮지 않는다', async () => {
  start();
  const socket = await openAt(0);
  const slow = deferred<Login>();
  read.mockReturnValueOnce(slow.promise).mockReturnValueOnce(loginOf('c'));
  notify();
  notify();
  await flush();
  slow.resolve(loginOf('b'));
  await flush();
  expect(socket.messages.slice(1)).toEqual([
    { type: 'login', login: loginOf('b') },
    { type: 'login', login: loginOf('c') },
  ]);
});

test('끊기면 3초마다 다시 잇는다', async () => {
  start();
  socketAt(0).drop();
  await vi.advanceTimersByTimeAsync(RETRY_MS - 1);
  expect(FakeSocket.all).toHaveLength(1);
  await vi.advanceTimersByTimeAsync(1);
  (await openAt(1)).drop();
  await vi.advanceTimersByTimeAsync(RETRY_MS);
  expect(FakeSocket.all).toHaveLength(3);
  expect((await openAt(2)).messages).toMatchObject([{ type: 'hello' }]);
});

test('밀려나면 이유를 남기고 다시 잇지 않는다', async () => {
  start();
  const socket = await openAt(0);
  socket.drop(CLOSE_REPLACED);
  notify();
  await vi.advanceTimersByTimeAsync(10_000);
  expect(FakeSocket.all).toHaveLength(1);
  expect(info.mock.calls).toEqual([['castboard: 같은 device.id를 쓰는 다른 기기가 연결돼 멈춘다']]);
});

test('다시 부르면 앞 연결과 구독을 정리한다', async () => {
  start();
  const first = await openAt(0);
  start();
  expect(first.closeCount).toBe(1);
  expect(unsubscribe).toHaveBeenCalledTimes(1);
  await openAt(1);
  await vi.advanceTimersByTimeAsync(RETRY_MS);
  expect(FakeSocket.all).toHaveLength(2);
});

test('다시 이으려고 기다리는 중에 다시 부르면 앞 타이머를 지운다', async () => {
  start();
  socketAt(0).drop();
  start();
  await vi.advanceTimersByTimeAsync(RETRY_MS);
  expect(FakeSocket.all).toHaveLength(2);
});

test('정리된 소켓이 늦게 열리면 닫고 아무것도 보내지 않는다', async () => {
  start();
  start();
  const first = socketAt(0);
  // 안드로이드는 연결 중인 소켓의 close를 무시해 나중에 열린다
  first.readyState = 0;
  await openAt(0);
  expect(first.closeCount).toBe(2);
  expect(first.sent).toEqual([]);
  first.receive({ type: 'error', reason: '늦은 이벤트' });
  first.receive(applyOf('b'));
  await vi.advanceTimersByTimeAsync(RETRY_MS);
  expect(info).not.toHaveBeenCalled();
  expect(read).not.toHaveBeenCalled();
  expect(FakeSocket.all).toHaveLength(2);
});

test('다시 부르면 앞 세션이 읽던 전환을 이어서 하지 않는다', async () => {
  start();
  const first = await openAt(0);
  const reading = deferred<Login>();
  read.mockReturnValueOnce(reading.promise);
  first.receive(applyOf('b'));
  await flush();
  start();
  // 앞 세션의 read가 끝나지 않아도 새 연결은 막히지 않는다
  const second = await openAt(1);
  expect(second.messages).toHaveLength(1);
  reading.resolve(loginOf('a'));
  await flush();
  expect(apply).not.toHaveBeenCalled();
  expect(native.reload).not.toHaveBeenCalled();
  expect(second.messages).toHaveLength(1);
});

test('다시 불러도 앞 세션의 apply가 끝나면 재시작한다', async () => {
  const applying = deferred<void>();
  apply.mockReturnValue(applying.promise);
  start();
  const first = await openAt(0);
  first.receive(applyOf('b'));
  await flush();
  start();
  expect(native.reload).not.toHaveBeenCalled();
  applying.resolve();
  await flush();
  expect(native.reload).toHaveBeenCalledTimes(1);
});

test('subscribe와 해제가 던져도 연결은 돈다', async () => {
  subscribe.mockImplementationOnce(() => {
    throw new Error('SECRET');
  });
  start();
  expect((await openAt(0)).messages).toHaveLength(1);
  unsubscribe.mockImplementation(() => {
    throw new Error('SECRET');
  });
  start();
  start();
  expect((await openAt(2)).messages).toHaveLength(1);
  expect(info.mock.calls).toEqual([
    ['castboard: 앱의 subscribe가 실패했다 (Error)'],
    ['castboard: 앱의 구독 해제가 실패했다 (Error)'],
  ]);
});

test('subscribe가 거절된 Promise를 돌려줘도 처리되지 않은 거절이 없다', async () => {
  // 타입을 지키지 않은 앱(JS)을 흉내 낸다
  subscribe.mockImplementation((() => Promise.reject(new Error('SECRET'))) as () => never);
  start();
  expect((await openAt(0)).messages).toHaveLength(1);
  expect(info.mock.calls).toEqual([['castboard: 앱의 subscribe가 실패했다 (Error)']]);
});
