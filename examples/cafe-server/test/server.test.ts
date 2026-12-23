import { createHmac } from 'node:crypto';
import { setTimeout as sleep } from 'node:timers/promises';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';

import { ACCOUNTS, type Profile } from '../src/accounts.ts';
import { startCafeServer, type Session } from '../src/server.ts';

type Options = Parameters<typeof startCafeServer>[0];

const REGULAR = { email: 'regular@cafe.test', password: 'cafe1234' };

let server: Awaited<ReturnType<typeof startCafeServer>>;

const start = async (options: Partial<Options> = {}) => {
  server = await startCafeServer({ port: 0, refreshDelayMs: 0, rotate: false, ...options });
};

const post = (path: string, body: unknown) =>
  fetch(`http://127.0.0.1:${server.port}${path}`, {
    method: 'POST',
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });

const login = async () => (await (await post('/login', REGULAR)).json()) as Session;
const refresh = (refreshToken: string) => post('/refresh', { refreshToken });
const me = (accessToken: string) =>
  fetch(`http://127.0.0.1:${server.port}/me`, {
    headers: { authorization: `Bearer ${accessToken}` },
  });

beforeEach(async () => {
  // Date만 가짜로 둔다. 타이머까지 바꾸면 http가 멈춘다
  vi.useFakeTimers({ toFake: ['Date'] });
  await start();
});

afterEach(async () => {
  vi.useRealTimers();
  await server.close();
});

test('로그인하고 내 정보를 읽는다', async () => {
  const session = await login();
  expect(session.accountId).toBe('user-regular');
  expect(session.refreshExpiresAt).toBe(Date.now() + 14 * 24 * 60 * 60_000);

  const response = await me(session.accessToken);
  expect(response.status).toBe(200);
  const profile = (await response.json()) as Profile;
  expect(profile).toMatchObject({ accountId: 'user-regular', name: '박여름', points: 12400 });
  expect(profile.orders).toHaveLength(8);
  expect(profile).not.toHaveProperty('email');
});

test('비밀번호가 틀리면 401이다', async () => {
  expect((await post('/login', { ...REGULAR, password: 'wrong' })).status).toBe(401);
});

test('서버를 다시 띄워도 옛 토큰이 통한다', async () => {
  const { refreshToken } = await login();
  await server.close();
  await start();
  expect((await refresh(refreshToken)).status).toBe(200);
});

test('1분 지난 액세스 토큰은 401이다', async () => {
  const { accessToken, refreshToken } = await login();
  vi.setSystemTime(Date.now() + 61_000);
  expect((await me(accessToken)).status).toBe(401);
  expect((await refresh(refreshToken)).status).toBe(200);
});

test('토큰의 쓰임을 바꿔 쓰지 못한다', async () => {
  const { accessToken, refreshToken } = await login();
  expect((await me(refreshToken)).status).toBe(401);
  expect((await refresh(accessToken)).status).toBe(401);
});

test('서명을 바꾼 토큰은 401이다', async () => {
  const { accessToken } = await login();
  const [payload = '', signature = ''] = accessToken.split('.');
  const swapped = (signature.startsWith('A') ? 'B' : 'A') + signature.slice(1);
  expect((await me(`${payload}.${swapped}`)).status).toBe(401);
  expect((await me(`${payload}.${signature.slice(0, 8)}`)).status).toBe(401);
  expect((await me(payload)).status).toBe(401);
});

test('서명은 맞고 내용이 어긋난 토큰은 401이다', async () => {
  const signed = (content: string) => {
    const encoded = Buffer.from(content).toString('base64url');
    const signature = createHmac('sha256', 'cafe-dev-secret').update(encoded).digest('base64url');
    return `${encoded}.${signature}`;
  };
  const exp = Date.now() + 60_000;
  const contents = [
    ...['', '{', 'null', '1', '"글"'],
    JSON.stringify({ kind: 'refresh', exp }),
    JSON.stringify({ kind: 'refresh', exp, sub: 1 }),
  ];
  for (const content of contents) {
    expect((await me(signed(content))).status).toBe(401);
    expect((await refresh(signed(content))).status).toBe(401);
  }
});

test('예상 못 한 예외는 500이고 서버는 산다', async () => {
  const consoleError = vi.spyOn(console, 'error').mockReturnValue();
  vi.spyOn(ACCOUNTS, 'find').mockImplementationOnce(() => {
    throw new Error('비밀');
  });
  expect((await post('/login', REGULAR)).status).toBe(500);
  expect(consoleError.mock.calls).toEqual([['요청을 처리하지 못했다 (Error)']]);
  vi.restoreAllMocks();

  expect((await post('/login', REGULAR)).status).toBe(200);
});

test('rotate면 옛 리프레시 토큰이 바로 죽는다', async () => {
  await server.close();
  await start({ refreshDelayMs: 200, rotate: true });
  const { refreshToken } = await login();

  let isFirstDone = false;
  const first = refresh(refreshToken).finally(() => {
    isFirstDone = true;
  });
  // 첫 요청이 서버에 먼저 닿게 한다
  await sleep(50);
  expect((await refresh(refreshToken)).status).toBe(401);
  expect(isFirstDone).toBe(false);

  const response = await first;
  expect(response.status).toBe(200);
  const next = (await response.json()) as Session;
  expect((await refresh(next.refreshToken)).status).toBe(200);
});

test.each(['nope', 'null', '{"email":1}'])('어긋난 본문 %s은 400이고 서버는 산다', async (body) => {
  expect((await post('/login', body)).status).toBe(400);
  expect((await post('/refresh', body)).status).toBe(400);
  expect((await post('/login', REGULAR)).status).toBe(200);
});
