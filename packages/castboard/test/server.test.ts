import { once } from 'node:events';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { get, type IncomingMessage } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { text } from 'node:stream/consumers';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { WebSocket } from 'ws';

import type { AppCommand, Login, WebCommand, WebMessage } from '../src/protocol';
import { startServer } from '../src/server/server';
import { startFakeApp } from './fakeApp';

type State = Extract<WebMessage, { type: 'state' }>;

let root: string;
let logs: string[];
let cleanups: (() => unknown)[];

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'castboard-'));
  mkdirSync(join(root, 'web'));
  logs = [];
  cleanups = [];
});

afterEach(async () => {
  for (const cleanup of cleanups.reverse()) await cleanup();
  rmSync(root, { recursive: true });
});

const start = async () => {
  const server = await startServer({
    port: 0,
    drawerFile: join(root, 'home', 'drawers.json'),
    webDir: join(root, 'web'),
    log: (line) => logs.push(line),
  });
  cleanups.push(server.close);
  return server;
};

const connect = async (port: number, path: string, origin?: string) => {
  const socket = new WebSocket(`ws://127.0.0.1:${port}${path}`, { origin });
  const received: string[] = [];
  socket.on('message', (data: Buffer) => received.push(data.toString()));
  await once(socket, 'open');
  cleanups.push(() => socket.terminate());
  return { socket, received };
};

const openWeb = async (port: number) => {
  const { socket, received } = await connect(port, '/web', `http://127.0.0.1:${port}`);
  const messages = () => received.map((line) => JSON.parse(line) as WebMessage);
  const state = (): State => {
    const last = messages().findLast((message) => message.type === 'state');
    if (!last) throw new Error('state를 받지 못했다');
    return last;
  };
  const resultOf = (id: number) =>
    vi.waitFor(() => {
      const result = messages().find((message) => message.type === 'result' && message.id === id);
      if (!result) throw new Error(`${id}번 결과를 받지 못했다`);
      return result;
    });
  let lastId = 0;
  const run = async (command: WebCommand) => {
    lastId += 1;
    socket.send(JSON.stringify({ id: lastId, command }));
    expect(await resultOf(lastId)).toEqual({ type: 'result', id: lastId, ok: true });
  };
  const device = () => {
    const [first] = state().devices;
    if (!first) throw new Error('기기가 없다');
    return first;
  };
  const cards = () => state().drawers.flatMap((drawer) => drawer.cards);
  const waitForLogin = (accountId: string) =>
    vi.waitFor(() => expect(device().login?.accountId).toBe(accountId));
  await vi.waitFor(state);
  return { socket, received, state, resultOf, run, device, cards, waitForLogin };
};

const loginOf = (accountId: string): Login => ({
  accountId,
  expiresAt: null,
  data: { accountId, expiresAt: null, token: `SECRET-${accountId}` },
});

const startApp = async (port: number, ignoreApply = false) => {
  const app = await startFakeApp({
    port,
    id: 'd1',
    name: 'iPhone',
    platform: 'ios',
    login: loginOf('A'),
    ignoreApply,
  });
  cleanups.push(app.stop);
  return app;
};

// A와 B를 저장하고 B로 로그인한 기기에 A 전환을 보낸 상태
const switchToA = async (ignoreApply = false) => {
  const { port } = await start();
  const web = await openWeb(port);
  const app = await startApp(port, ignoreApply);
  await web.waitForLogin('A');
  const deviceKey = web.device().key;
  await web.run({ type: 'save', deviceKey, name: '이름 A' });
  app.setLogin(loginOf('B'));
  await web.waitForLogin('B');
  await web.run({ type: 'save', deviceKey, name: '이름 B' });
  const target = web.cards().find(({ accountId }) => accountId === 'A')?.id ?? '';
  await web.run({ type: 'switch', deviceKey, target, discardUnsaved: false });
  return { web, target };
};

const request = async (port: number, path: string) => {
  const [response] = (await once(get({ host: '127.0.0.1', port, path }), 'response')) as [
    IncomingMessage,
  ];
  return {
    status: response.statusCode,
    type: response.headers['content-type'],
    body: await text(response),
  };
};

test('저장하고 전환하면 전환됨이 된다', async () => {
  const { web, target } = await switchToA();
  await vi.waitFor(() =>
    expect(web.device()).toMatchObject({
      connected: true,
      login: { accountId: 'A' },
      status: { kind: 'switched', target },
    }),
  );
});

test('웹이 받은 모든 메시지와 로그에 토큰이 없다', async () => {
  const { web } = await switchToA();
  await vi.waitFor(() => expect(web.device().status.kind).toBe('switched'));
  expect([...web.received, ...logs].join('\n')).not.toContain('SECRET');
});

test('계정이 계속 다르면 실패다', async () => {
  const { web, target } = await switchToA(true);
  await vi.waitFor(() =>
    expect(web.device().status).toEqual({
      kind: 'failed',
      target,
      reason: '다시 켰는데 다른 계정으로 로그인돼 있다',
    }),
  );
});

test('서버를 다시 띄워도 서랍이 남는다', async () => {
  const first = await start();
  const web = await openWeb(first.port);
  await startApp(first.port);
  await web.waitForLogin('A');
  await web.run({ type: 'save', deviceKey: web.device().key, name: '이름 A' });
  // 웹과 앱이 붙은 채로도 끝난다
  await first.close();

  const second = await start();
  const reopened = await openWeb(second.port);
  expect(reopened.cards()).toMatchObject([{ name: '이름 A', accountId: 'A' }]);
});

test('다른 사이트의 연결과 모르는 경로를 거절한다', async () => {
  const { port } = await start();
  const rejected = 'Unexpected server response: 403';
  const own = `http://127.0.0.1:${port}`;
  await expect(connect(port, '/web', 'http://evil.test')).rejects.toThrow(rejected);
  await expect(connect(port, '/app', 'http://evil.test')).rejects.toThrow(rejected);
  await expect(connect(port, '/other', own)).rejects.toThrow(rejected);
});

test('바뀌면 모든 웹 연결이 state를 받는다', async () => {
  const { port } = await start();
  const webs = [await openWeb(port), await openWeb(port)];
  await startApp(port);
  await Promise.all(webs.map((web) => web.waitForLogin('A')));
});

test('어긋난 메시지를 버리고 연결은 산다', async () => {
  const { port } = await start();
  const web = await openWeb(port);
  const { socket, received } = await connect(port, '/app');
  const errors = () => received.map((line) => JSON.parse(line) as AppCommand);

  socket.send('nope');
  socket.send(JSON.stringify({ type: 'login', login: null }));
  await vi.waitFor(() =>
    expect(errors()).toEqual([
      { type: 'error', reason: 'JSON이 아니다' },
      { type: 'error', reason: '첫 메시지는 hello여야 한다' },
    ]),
  );

  const device = { id: 'd1', name: 'iPhone' };
  const place = { app: 'cafe', env: 'development' };
  const hello = { type: 'hello', ...place, bootId: 'b1', platform: 'ios', device, login: null };
  socket.send(JSON.stringify(hello));
  await vi.waitFor(() => expect(web.device()).toMatchObject({ ...place, name: 'iPhone' }));
});

test('어긋난 웹 요청은 id가 있을 때만 이유를 돌려준다', async () => {
  const { port } = await start();
  const { socket, received, resultOf } = await openWeb(port);
  socket.send('nope');
  socket.send(JSON.stringify({ command: { type: 'later' } }));
  socket.send(JSON.stringify({ id: 7, command: { type: 'later' } }));
  expect(await resultOf(7)).toMatchObject({ ok: false });
  socket.send(JSON.stringify({ id: 8, command: { type: 'remove', cardId: '없음' } }));
  expect(await resultOf(8)).toMatchObject({ ok: false, reason: '카드를 찾지 못했다' });
  // state 하나와 결과 둘뿐이다
  expect(received).toHaveLength(3);
});

test('깨진 프레임을 받아도 서버가 산다', async () => {
  const { port } = await start();
  const { socket } = await connect(port, '/app');
  // UTF-8이 아닌 글 프레임이면 서버 쪽 소켓이 error를 낸다
  socket.send(Buffer.from([0xff]), { binary: false });
  await once(socket, 'close');
  await openWeb(port);
});

test('웹 화면 파일을 준다', async () => {
  const { port } = await start();
  expect(await request(port, '/')).toMatchObject({
    status: 404,
    body: '웹 화면이 없다. pnpm build를 먼저 돌린다',
  });

  writeFileSync(join(root, 'web', 'index.html'), '<p>화면</p>');
  writeFileSync(join(root, 'web', 'main.js'), 'void 0;');
  expect(await request(port, '/')).toEqual({
    status: 200,
    type: 'text/html; charset=utf-8',
    body: '<p>화면</p>',
  });
  expect(await request(port, '/main.js?v=1')).toMatchObject({
    status: 200,
    type: 'text/javascript; charset=utf-8',
  });
  expect((await request(port, '/none.js')).status).toBe(404);
  expect((await request(port, '/%')).status).toBe(404);
});

test('폴더 밖 파일을 주지 않는다', async () => {
  writeFileSync(join(root, 'secret.txt'), 'SECRET');
  const { port } = await start();
  const { status, body } = await request(port, '/..%2fsecret.txt');
  expect(status).toBe(404);
  expect(body).not.toContain('SECRET');
});
