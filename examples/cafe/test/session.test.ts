import { afterEach, beforeEach, expect, test, vi } from 'vitest';

const { fetchMock, mmkv, reply, resetMmkv, sessionOf } = await vi.hoisted(() => import('./fakes'));
vi.mock('react-native', () => ({ Platform: { OS: 'ios' } }));
vi.mock('react-native-mmkv', () => ({ createMMKV: () => mmkv }));

const A = sessionOf('a');
const B = sessionOf('b');

let app: typeof import('../src/session');

const saved = () => mmkv.getString(app.SESSION_KEY);

beforeEach(async () => {
  resetMmkv();
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
  vi.resetModules();
  app = await import('../src/session');
  app.useSession.setState({ session: A });
});

afterEach(() => {
  vi.useRealTimers();
});

test('동시에 재발급해도 요청은 하나다', async () => {
  const next = { ...A, accessToken: 'access-a2', refreshToken: 'refresh-a2' };
  fetchMock.mockResolvedValue(reply(200, next));

  await Promise.all([app.refresh(), app.refresh()]);

  expect(fetchMock).toHaveBeenCalledOnce();
  expect(app.useSession.getState().session).toEqual(next);
  expect(app.pendingRefresh()).toBeNull();
});

test.each([
  ['200', () => reply(200, { ...A, refreshToken: 'refresh-a2' })],
  ['401', () => reply(401)],
])('늦게 온 재발급(%s)이 새 로그인을 섞지 않는다', async (_, late) => {
  const refreshing = Promise.withResolvers<Response>();
  fetchMock.mockReturnValueOnce(refreshing.promise).mockResolvedValueOnce(reply(200, B));

  const refreshed = app.refresh();
  await app.login('b@cafe.test', 'cafe1234');
  const savedB = saved();
  refreshing.resolve(late());
  await refreshed;

  expect(app.useSession.getState().session).toEqual(B);
  expect(saved()).toBe(savedB);
  expect(savedB).toContain(B.refreshToken);
});

test('재발급이 401이면 로그아웃한다', async () => {
  fetchMock.mockResolvedValue(reply(401));
  await app.refresh();
  expect(app.useSession.getState().session).toBeNull();
  expect(saved()).not.toContain(A.refreshToken);
});

test('재발급이 네트워크 오류면 로그인을 남기고 던진다', async () => {
  const before = saved();
  fetchMock.mockRejectedValue(new TypeError('Network request failed'));
  await expect(app.refresh()).rejects.toThrow('Network request failed');
  expect(app.useSession.getState().session).toEqual(A);
  expect(saved()).toBe(before);
  expect(app.pendingRefresh()).toBeNull();
});

test('답이 없는 재발급은 15초 뒤 끊는다', async () => {
  vi.useFakeTimers();
  fetchMock.mockImplementation(
    (_, { signal }) =>
      new Promise((_resolve, reject) => {
        signal?.addEventListener('abort', () => reject(new Error('aborted')));
      }),
  );
  const refreshed = expect(app.refresh()).rejects.toThrow('aborted');
  await vi.advanceTimersByTimeAsync(14_999);
  expect(app.pendingRefresh()).not.toBeNull();
  await vi.advanceTimersByTimeAsync(1);
  await refreshed;
});

test('저장된 로그인으로 다시 켜진다', async () => {
  vi.resetModules();
  const { useSession } = await import('../src/session');
  expect(useSession.getState().session).toEqual(A);
});

test('저장된 모양이 다르면 로그아웃 상태로 켜진다', async () => {
  mmkv.set(app.SESSION_KEY, '{"state":{"session":{"accountId":"user-a"}},"version":0}');
  vi.resetModules();
  const { useSession } = await import('../src/session');
  expect(useSession.getState().session).toBeNull();
});
