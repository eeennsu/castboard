import { beforeEach, expect, test, vi } from 'vitest';

const { fetchMock, mmkv, reply, resetMmkv, sessionOf } = await vi.hoisted(() => import('./fakes'));
vi.mock('react-native', () => ({ Platform: { OS: 'ios' } }));
vi.mock('react-native-mmkv', () => ({ createMMKV: () => mmkv }));

const A = sessionOf('a');
const B = sessionOf('b');
const NEXT = { ...A, accessToken: 'access-a2', refreshToken: 'refresh-a2' };
const PROFILE = { name: '박여름', label: '단골', points: 12_400, coupons: 5, orders: [] };

let session: typeof import('../src/session');
let fetchProfile: typeof import('../src/profile').fetchProfile;

const requests = () =>
  fetchMock.mock.calls.map(([url, { headers }]) => [
    new URL(url).pathname,
    new Headers(headers).get('authorization'),
  ]);

beforeEach(async () => {
  resetMmkv();
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
  vi.resetModules();
  session = await import('../src/session');
  ({ fetchProfile } = await import('../src/profile'));
  session.useSession.setState({ session: A });
});

test('401이면 재발급한 토큰으로 한 번만 다시 부른다', async () => {
  fetchMock.mockImplementation((url) =>
    Promise.resolve(url.endsWith('/refresh') ? reply(200, NEXT) : reply(401)),
  );
  await expect(fetchProfile()).rejects.toThrow('HTTP 401');
  expect(requests()).toEqual([
    ['/me', 'Bearer access-a'],
    ['/refresh', null],
    ['/me', 'Bearer access-a2'],
  ]);
});

test('앞 계정의 재발급이 도는 중이어도 새 계정은 바로 부른다', async () => {
  const refreshing = Promise.withResolvers<Response>();
  fetchMock.mockReturnValueOnce(refreshing.promise).mockResolvedValueOnce(reply(200, PROFILE));
  const failed = expect(session.refresh()).rejects.toThrow('Network request failed');
  session.logout();
  session.useSession.setState({ session: B });

  expect(await fetchProfile()).toEqual(PROFILE);
  expect(requests().at(-1)).toEqual(['/me', 'Bearer access-b']);
  refreshing.reject(new TypeError('Network request failed'));
  await failed;
});

test('늦은 401이 새 계정을 재발급하지 않는다', async () => {
  const late = Promise.withResolvers<Response>();
  fetchMock.mockReturnValueOnce(late.promise).mockResolvedValue(reply(200, PROFILE));
  const fetching = expect(fetchProfile()).rejects.toThrow('HTTP 401');
  await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledOnce());
  session.useSession.setState({ session: B });
  late.resolve(reply(401));
  await fetching;
  expect(fetchMock).toHaveBeenCalledOnce();
});

test('재발급을 기다리는 동안 계정이 바뀌면 새 계정의 정보를 돌려주지 않는다', async () => {
  const refreshing = Promise.withResolvers<Response>();
  fetchMock.mockReturnValueOnce(refreshing.promise).mockResolvedValue(reply(200, PROFILE));
  const refreshed = session.refresh();
  const fetching = expect(fetchProfile()).rejects.toThrow('HTTP 401');
  session.useSession.setState({ session: B });
  refreshing.resolve(reply(200, NEXT));
  await refreshed;
  await fetching;
  expect(fetchMock).toHaveBeenCalledOnce();
});

test('도는 재발급이 있으면 새 토큰으로 부른다', async () => {
  fetchMock.mockImplementation((url) =>
    Promise.resolve(reply(200, url.endsWith('/refresh') ? NEXT : PROFILE)),
  );
  const refreshed = session.refresh();
  expect(await fetchProfile()).toEqual(PROFILE);
  await refreshed;
  expect(requests()).toEqual([
    ['/refresh', null],
    ['/me', 'Bearer access-a2'],
  ]);
});
