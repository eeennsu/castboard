import type { CastboardOptions } from 'castboard';
import { beforeEach, expect, test, vi } from 'vitest';

const { fetchMock, mmkv, reply, resetMmkv, sessionOf } = await vi.hoisted(() => import('./fakes'));
const connectCastboard = vi.hoisted(() => vi.fn<(options: CastboardOptions) => void>());
vi.mock('react-native', () => ({ Platform: { OS: 'ios' } }));
vi.mock('react-native-mmkv', () => ({ createMMKV: () => mmkv }));
vi.mock('expo-device', () => ({ deviceName: null, modelName: 'iPhone 17' }));
vi.mock('castboard', () => ({ connectCastboard }));

const A = sessionOf('a');
const B = sessionOf('b');

let app: typeof import('../src/session');

const start = async () => {
  vi.resetModules();
  app = await import('../src/session');
  await import('../src/castboard');
  const options = connectCastboard.mock.lastCall?.[0];
  if (!options) throw new Error('connectCastboard를 부르지 않았다');
  return options;
};

const saved = () => mmkv.getString(app.SESSION_KEY);

const dataOf = async ({ session }: CastboardOptions) => {
  const login = await session.read();
  if (!login) throw new Error('로그인이 없다');
  return login.data;
};

// 다른 기기에서 저장한 B의 카드
const cardOfB = async () => {
  const options = await start();
  app.useSession.setState({ session: B });
  const data = await dataOf(options);
  resetMmkv();
  return data;
};

beforeEach(() => {
  resetMmkv();
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
});

test('read는 도는 재발급이 끝난 값을 돌려준다', async () => {
  const { session } = await start();
  app.useSession.setState({ session: A });
  const refreshing = Promise.withResolvers<Response>();
  fetchMock.mockReturnValue(refreshing.promise);

  const refreshed = app.refresh();
  let isRead = false;
  const reading = Promise.resolve(session.read()).finally(() => {
    isRead = true;
  });
  await new Promise((resolve) => setTimeout(resolve, 10));
  expect(isRead).toBe(false);

  const next = { ...A, refreshToken: 'refresh-a2', refreshExpiresAt: A.refreshExpiresAt + 1 };
  refreshing.resolve(reply(200, next));
  await refreshed;
  const login = await reading;
  expect(login).toMatchObject({ accountId: A.accountId, expiresAt: next.refreshExpiresAt });
  expect(login?.data).toBe(saved());
  expect(login?.data).toContain('refresh-a2');
});

test('재발급이 실패해도 read는 저장된 값을 돌려준다', async () => {
  const { session } = await start();
  app.useSession.setState({ session: A });
  fetchMock.mockRejectedValue(new TypeError('Network request failed'));
  const refreshed = expect(app.refresh()).rejects.toThrow();
  expect(await session.read()).toMatchObject({ accountId: A.accountId, data: saved() });
  await refreshed;
});

test.each(['{', '{"state":{"session":{"accountId":"user-a"}},"version":0}'])(
  '저장된 글 %s를 읽을 수 없으면 read는 스토어처럼 로그아웃으로 본다',
  async (text) => {
    mmkv.set('session', text);
    const { session } = await start();
    expect(app.useSession.getState().session).toBeNull();
    expect(await session.read()).toBeNull();
  },
);

test('read 값을 apply하면 같은 로그인이 된다', async () => {
  const { session } = await start();
  app.useSession.setState({ session: A });
  const first = await session.read();

  await session.apply(null);
  expect(await session.read()).toBeNull();
  await session.apply(first?.data ?? null);
  expect(await session.read()).toEqual(first);
});

test('apply는 스토어를 거치지 않는다', async () => {
  const card = await cardOfB();
  const { session } = await start();
  app.useSession.setState({ session: A });

  await session.apply(card);
  expect(saved()).toBe(card);
  expect(app.useSession.getState().session).toEqual(A);
});

test('apply 뒤에는 재발급하지 않고 저장소를 덮지 않는다', async () => {
  const card = await cardOfB();
  const { session } = await start();
  app.useSession.setState({ session: A });

  await session.apply(card);
  await app.refresh();
  expect(fetchMock).not.toHaveBeenCalled();
  app.useSession.setState({ session: A });
  expect(saved()).toBe(card);
});

test.each([
  ['200', () => reply(200, { ...A, refreshToken: 'refresh-a2' })],
  ['401', () => reply(401)],
])('apply 전에 떠난 재발급의 응답(%s)도 저장소를 덮지 않는다', async (_, late) => {
  const card = await cardOfB();
  const { session } = await start();
  app.useSession.setState({ session: A });
  const refreshing = Promise.withResolvers<Response>();
  fetchMock.mockReturnValue(refreshing.promise);

  const refreshed = app.refresh();
  await session.apply(card);
  refreshing.resolve(late());
  await refreshed;
  expect(saved()).toBe(card);
});

test('apply가 실패하면 던지고 다시 저장할 수 있다', async () => {
  const { session } = await start();
  app.useSession.setState({ session: A });

  expect(() => session.apply({ token: 'x' })).toThrow();
  const set = vi.spyOn(mmkv, 'set').mockImplementationOnce(() => {
    throw new Error('저장소가 가득 찼다');
  });
  expect(() => session.apply('B')).toThrow('저장소가 가득 찼다');
  set.mockRestore();

  app.useSession.setState({ session: B });
  expect(saved()).toContain(B.refreshToken);
});

test('subscribe는 로그인이 바뀔 때만 알린다', async () => {
  const { session } = await start();
  const onChange = vi.fn();
  const unsubscribe = session.subscribe(onChange);

  mmkv.set('다른 키', '값');
  expect(onChange).not.toHaveBeenCalled();
  app.useSession.setState({ session: A });
  expect(onChange).toHaveBeenCalledOnce();

  unsubscribe();
  app.logout();
  expect(onChange).toHaveBeenCalledOnce();
});

test('기기 ID는 로그아웃 뒤에도 같다', async () => {
  const { device } = await start();
  app.useSession.setState({ session: A });
  app.logout();

  expect((await start()).device).toEqual(device);
  expect(device.id).not.toBe('');
  expect(device.name).toBe('iPhone 17');
});
