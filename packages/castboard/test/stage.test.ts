import { afterEach, beforeEach, expect, test, vi } from 'vitest';

import { CLOSE_REPLACED, type AppCommand, type Login, type WebCommand } from '../src/protocol';
import type { Drawer } from '../src/server/drawers';
import { createStage, SWITCH_TIMEOUT_MS, type AppLink, type Stage } from '../src/server/stage';

const NOW = 1_000_000;
const TWENTY_SECONDS = 20_000;

const place = { app: 'cafe', env: 'development' };

const loginOf = (accountId: string, token = `token-${accountId}`): Login => ({
  accountId,
  expiresAt: null,
  data: { token },
});

const card = (accountId: string) => ({
  ...loginOf(accountId),
  id: `card-${accountId}`,
  name: `이름-${accountId}`,
  savedAt: 0,
});

const setup = (cards = [card('A'), card('B')]) => {
  const save = vi.fn<(drawers: Drawer[]) => void>();
  const onChange = vi.fn<() => void>();
  const logs: string[] = [];
  const stage = createStage({
    drawers: [{ ...place, cards }],
    save,
    onChange,
    log: (line) => logs.push(line),
  });
  return { stage, save, onChange, logs };
};

type Connection = { bootId?: string; accountId: string | null; id?: string; login?: Login };

const helloOf = ({ bootId = 'boot-1', accountId, id = 'd1', login }: Connection) => ({
  type: 'hello' as const,
  ...place,
  bootId,
  platform: 'ios' as const,
  device: { id, name: 'iPhone' },
  login: login ?? (accountId === null ? null : loginOf(accountId)),
});

const connect = (stage: Stage, connection: Connection) => {
  const sent: AppCommand[] = [];
  const closed: number[] = [];
  const link: AppLink = {
    send: (command) => sent.push(command),
    close: (code) => closed.push(code),
  };
  stage.hello(link, helloOf(connection));
  return { link, sent, closed };
};

const deviceOf = (stage: Stage, id = 'd1') => {
  const device = stage.view().devices.find(({ key }) => key === keyOf(id));
  if (!device) throw new Error(`${id} 기기가 없다`);
  return device;
};

const keyOf = (id = 'd1') => JSON.stringify([place.app, place.env, id]);
const statusOf = (stage: Stage, id?: string) => deviceOf(stage, id).status;

const switchTo = (target: string | null, discardUnsaved = false, id?: string): WebCommand => ({
  type: 'switch',
  deviceKey: keyOf(id),
  target,
  discardUnsaved,
});

const applyOf = (accountId: string, token?: string) => ({
  type: 'apply',
  accountId,
  data: loginOf(accountId, token).data,
});

const ok = { ok: true, value: null };
const rejected = (reason: string) => ({ ok: false, reason });
const switching = { kind: 'switching', target: 'card-B' };
const switched = { kind: 'switched', target: 'card-B' };
const failed = (reason: string) => ({ kind: 'failed', target: 'card-B', reason });

const TIMED_OUT = '30초 안에 앱이 다시 연결되지 않았다';
const DIFFERENT = '다시 켰는데 다른 계정으로 로그인돼 있다';

// A로 로그인한 기기에 B 전환을 보낸 상태
const startSwitch = (cards?: Parameters<typeof setup>[0]) => {
  const context = setup(cards);
  const first = connect(context.stage, { accountId: 'A' });
  expect(context.stage.run(switchTo('card-B'))).toEqual(ok);
  return { ...context, first };
};

beforeEach(() => {
  vi.useFakeTimers({ now: NOW });
});

afterEach(() => {
  vi.useRealTimers();
});

test('다시 켜진 앱의 계정이 같으면 전환됨이다', () => {
  const { stage, first } = startSwitch();
  expect(first.sent).toEqual([applyOf('B')]);
  expect(statusOf(stage)).toEqual(switching);

  stage.closed(first.link);
  expect(deviceOf(stage)).toMatchObject({ connected: false, status: switching });
  connect(stage, { bootId: 'boot-2', accountId: 'B' });
  expect(statusOf(stage)).toEqual(switched);
  expect(vi.getTimerCount()).toBe(0);

  vi.advanceTimersByTime(SWITCH_TIMEOUT_MS);
  expect(statusOf(stage)).toEqual(switched);
});

test.each([['다른 계정', loginOf('A')] as const, ['로그아웃', null] as const])(
  '전환됨은 계정이 달라지면 풀린다: %s',
  (_, login) => {
    const { stage } = startSwitch();
    const second = connect(stage, { bootId: 'boot-2', accountId: 'B' });
    stage.login(second.link, loginOf('B', 'new'));
    expect(statusOf(stage)).toEqual(switched);

    stage.login(second.link, login);
    expect(statusOf(stage)).toEqual({ kind: 'idle' });
  },
);

test('로그아웃 상태로 전환한다', () => {
  const { stage } = setup();
  const { sent } = connect(stage, { accountId: 'A' });
  expect(stage.run(switchTo(null))).toEqual(ok);
  expect(sent).toEqual([{ type: 'apply', accountId: null, data: null }]);

  connect(stage, { bootId: 'boot-2', accountId: null });
  expect(statusOf(stage)).toEqual({ kind: 'switched', target: null });
});

test('전환 중 기존 연결의 로그인은 카드만 고친다', () => {
  const { stage, save, first } = startSwitch();
  stage.login(first.link, loginOf('B', 'new'));

  expect(statusOf(stage)).toEqual(switching);
  expect(save.mock.lastCall?.[0][0]?.cards[1]?.data).toEqual({ token: 'new' });
});

test('같은 bootId로 다시 이으면 계속 기다린다', () => {
  const { stage } = startSwitch();
  const { sent } = connect(stage, { accountId: 'B' });
  expect(statusOf(stage)).toEqual(switching);
  expect(sent).toEqual([]);
});

test('다르면 한 번 더 보내고 또 다르면 실패다', () => {
  const { stage } = startSwitch();
  const second = connect(stage, { bootId: 'boot-2', accountId: 'A' });
  expect(second.sent).toEqual([applyOf('B')]);
  expect(statusOf(stage)).toEqual(switching);

  const third = connect(stage, { bootId: 'boot-3', accountId: 'A' });
  expect(third.sent).toEqual([]);
  expect(statusOf(stage)).toEqual(failed(DIFFERENT));
  expect(vi.getTimerCount()).toBe(0);
});

test('다시 보내면 30초를 새로 잰다', () => {
  const { stage } = startSwitch();
  vi.advanceTimersByTime(TWENTY_SECONDS);
  connect(stage, { bootId: 'boot-2', accountId: 'A' });
  vi.advanceTimersByTime(TWENTY_SECONDS);
  expect(statusOf(stage)).toEqual(switching);
  vi.advanceTimersByTime(SWITCH_TIMEOUT_MS - TWENTY_SECONDS);
  expect(statusOf(stage)).toEqual(failed(TIMED_OUT));
});

test('전환 중 카드가 지워지면 실패다', () => {
  const { stage } = startSwitch();
  expect(stage.run({ type: 'remove', cardId: 'card-B' })).toEqual(ok);
  const { sent } = connect(stage, { bootId: 'boot-2', accountId: 'A' });
  expect(sent).toEqual([]);
  expect(statusOf(stage)).toEqual(failed('전환하던 카드가 지워졌다'));
});

test('전환 중 카드가 다른 계정이 되면 다시 보낸 계정으로 확인한다', () => {
  const { stage } = startSwitch();
  connect(stage, { accountId: 'C', id: 'd2' });
  expect(stage.run({ type: 'overwrite', deviceKey: keyOf('d2'), cardId: 'card-B' })).toEqual(ok);

  const second = connect(stage, { bootId: 'boot-2', accountId: 'A' });
  expect(second.sent).toEqual([applyOf('C')]);
  connect(stage, { bootId: 'boot-3', accountId: 'C' });
  expect(statusOf(stage)).toEqual(switched);
});

test('다시 보낼 때는 그사이 갱신된 카드 값을 보낸다', () => {
  const { stage, first } = startSwitch();
  stage.login(first.link, loginOf('B', 'new'));
  const { sent } = connect(stage, { bootId: 'boot-2', accountId: 'A' });
  expect(sent).toEqual([applyOf('B', 'new')]);
});

test('30초가 지나면 실패로 남고 칸이 보인다', () => {
  const { stage, onChange, first } = startSwitch();
  stage.closed(first.link);
  onChange.mockClear();
  vi.advanceTimersByTime(SWITCH_TIMEOUT_MS);
  expect(deviceOf(stage)).toMatchObject({ connected: false, status: failed(TIMED_OUT) });
  expect(onChange).toHaveBeenCalledTimes(1);
});

test('늦게 온 연결이 맞으면 전환됨이다', () => {
  const { stage, first } = startSwitch();
  stage.closed(first.link);
  vi.advanceTimersByTime(SWITCH_TIMEOUT_MS);
  connect(stage, { bootId: 'boot-2', accountId: 'B' });
  expect(deviceOf(stage)).toMatchObject({ connected: true, status: switched });
});

test('늦게 온 연결이 다르면 실패 그대로다', () => {
  const { stage, first } = startSwitch();
  stage.closed(first.link);
  vi.advanceTimersByTime(SWITCH_TIMEOUT_MS);
  const { sent } = connect(stage, { bootId: 'boot-2', accountId: 'A' });
  expect(sent).toEqual([]);
  expect(deviceOf(stage)).toMatchObject({ connected: true, status: failed(TIMED_OUT) });

  // 재시작 없이 소켓만 다시 이었으므로 전환의 결과가 아니다
  connect(stage, { bootId: 'boot-2', accountId: 'B' });
  expect(statusOf(stage)).toEqual(failed(TIMED_OUT));
});

test('앱이 실패를 알리면 재시작을 기다리지 않는다', () => {
  const { stage, first } = startSwitch();
  const reason = '앱의 apply가 실패했다(Error)';
  stage.applyFailed(first.link, reason);
  expect(statusOf(stage)).toEqual(failed(reason));

  vi.advanceTimersByTime(SWITCH_TIMEOUT_MS);
  stage.applyFailed(first.link, '늦은 실패');
  expect(statusOf(stage)).toEqual(failed(reason));

  expect(stage.run(switchTo('card-B'))).toEqual(ok);
  expect(statusOf(stage)).toEqual(switching);
});

test('연결되지 않은 기기의 전환을 거절한다', () => {
  const { stage, first } = startSwitch();
  stage.closed(first.link);
  vi.advanceTimersByTime(SWITCH_TIMEOUT_MS);
  first.sent.length = 0;

  const reason = '기기가 연결돼 있지 않다';
  expect(stage.run(switchTo('card-B'))).toEqual(rejected(reason));
  expect(stage.run(switchTo('card-B', false, '없는 기기'))).toEqual(rejected(reason));
  expect(first.sent).toEqual([]);
});

test('전환 중인 기기의 전환을 거절한다', () => {
  const { stage, first } = startSwitch();
  first.sent.length = 0;
  expect(stage.run(switchTo('card-A'))).toEqual(rejected('이미 전환하는 중이다'));
  expect(first.sent).toEqual([]);
});

test('만료된 카드로 전환하지 않는다', () => {
  const { stage } = setup([card('A'), { ...card('B'), expiresAt: NOW }]);
  const { sent } = connect(stage, { accountId: 'A' });
  expect(stage.run(switchTo('card-B'))).toEqual(
    rejected('만료된 카드다. 같은 계정으로 다시 로그인하면 되살아난다'),
  );
  expect(sent).toEqual([]);
});

test('저장 안 한 로그인은 버리겠다고 해야 전환한다', () => {
  const { stage } = setup();
  const { sent } = connect(stage, { accountId: 'C' });
  expect(stage.run(switchTo('card-B'))).toEqual(rejected('지금 로그인이 서랍에 없다'));
  expect(sent).toEqual([]);

  expect(stage.run(switchTo('card-B', true))).toEqual(ok);
  expect(sent).toEqual([applyOf('B')]);
});

test('다른 서랍의 카드로 전환하지 않는다', () => {
  const stage = createStage({
    drawers: [
      { ...place, cards: [card('A')] },
      { ...place, env: 'staging', cards: [card('B')] },
    ],
    save: vi.fn(),
    onChange: vi.fn(),
    log: vi.fn(),
  });
  const { sent } = connect(stage, { accountId: 'A' });
  expect(stage.run(switchTo('card-B'))).toEqual(rejected('카드를 찾지 못했다'));
  expect(sent).toEqual([]);
});

test('전환 중이면 저장·덮어쓰기·닫기를 거절한다', () => {
  const { stage } = startSwitch();
  const reason = rejected('이미 전환하는 중이다');
  const deviceKey = keyOf();
  expect(stage.run({ type: 'save', deviceKey, name: '새 카드' })).toEqual(reason);
  expect(stage.run({ type: 'overwrite', deviceKey, cardId: 'card-B' })).toEqual(reason);
  expect(stage.run({ type: 'dismiss', deviceKey })).toEqual(reason);
});

test('로그아웃 상태면 저장·덮어쓰기를 거절한다', () => {
  const { stage } = setup();
  connect(stage, { accountId: null });
  const reason = rejected('로그인한 계정이 없다');
  const deviceKey = keyOf();
  expect(stage.run({ type: 'save', deviceKey, name: '새 카드' })).toEqual(reason);
  expect(stage.run({ type: 'overwrite', deviceKey, cardId: 'card-B' })).toEqual(reason);
});

test('같은 연결의 두 번째 hello로 자기 연결을 닫지 않는다', () => {
  const { stage } = setup();
  const { link, closed } = connect(stage, { accountId: 'A' });
  stage.hello(link, helloOf({ accountId: 'B' }));
  expect(closed).toEqual([]);
  expect(deviceOf(stage).login?.accountId).toBe('B');
});

test('밀려난 연결의 늦은 메시지를 표시에 쓰지 않는다', () => {
  const { stage, save, first } = startSwitch();
  const second = connect(stage, { accountId: 'A' });

  stage.login(first.link, loginOf('B', 'late'));
  expect(save.mock.lastCall?.[0][0]?.cards[1]?.data).toEqual({ token: 'late' });
  stage.applyFailed(first.link, '늦은 실패');
  stage.hello(first.link, helloOf({ bootId: 'boot-9', accountId: 'B' }));
  expect(deviceOf(stage)).toMatchObject({ login: { accountId: 'A' }, status: switching });
  expect(second.closed).toEqual([]);
});

test('다시 보낸 값을 받은 앱이 소켓만 다시 이으면 계속 기다린다', () => {
  const { stage } = startSwitch();
  const second = connect(stage, { bootId: 'boot-2', accountId: 'A' });
  expect(second.sent).toEqual([applyOf('B')]);

  const { sent } = connect(stage, { bootId: 'boot-2', accountId: 'B' });
  expect(statusOf(stage)).toEqual(switching);
  expect(sent).toEqual([]);
});

test('상태가 바뀔 때마다 알린다', () => {
  const { stage, onChange } = setup();
  const { link } = connect(stage, { accountId: 'A' });
  const expectNotified = (act: () => void) => {
    onChange.mockClear();
    act();
    expect(onChange).toHaveBeenCalled();
  };
  expectNotified(() => stage.login(link, loginOf('B')));
  expectNotified(() => stage.run({ type: 'rename', cardId: 'card-A', name: '새 이름' }));
  expectNotified(() => stage.run(switchTo('card-A')));
  expectNotified(() => stage.applyFailed(link, '실패'));
  expectNotified(() => stage.run({ type: 'dismiss', deviceKey: keyOf() }));
  expectNotified(() => stage.closed(link));
});

test('새 연결 뒤에 온 옛 연결의 끊김을 무시한다', () => {
  const { stage } = setup();
  const first = connect(stage, { accountId: 'A' });
  connect(stage, { bootId: 'boot-2', accountId: 'A' });
  stage.closed(first.link);
  expect(deviceOf(stage).connected).toBe(true);
  expect(first.closed).toEqual([CLOSE_REPLACED]);
});

test('옛 연결이 닫히면서 바로 끊김을 알려도 새 연결이 남는다', () => {
  const { stage } = setup();
  const link: AppLink = { send: vi.fn(), close: () => stage.closed(link) };
  stage.hello(link, helloOf({ accountId: 'A' }));
  stage.run(switchTo('card-B'));
  connect(stage, { bootId: 'boot-2', accountId: 'B' });
  expect(deviceOf(stage)).toMatchObject({ connected: true, status: switched });
});

test('파일에 쓰지 못하면 카드가 그대로고 이유를 돌려준다', () => {
  const { stage, save, logs } = setup();
  save.mockImplementation(() => {
    throw new Error('EACCES');
  });
  const before = stage.view().drawers;
  expect(stage.run({ type: 'remove', cardId: 'card-B' })).toEqual(
    rejected('서랍 파일에 쓰지 못했다'),
  );
  expect(stage.view().drawers).toEqual(before);
  expect(logs).toEqual([]);

  // 자동 갱신은 새 값을 메모리에 두고 다음 저장 때 함께 쓴다
  connect(stage, { accountId: 'A', login: loginOf('A', 'new') });
  expect(logs).toHaveLength(1);
  save.mockReset();
  expect(stage.run({ type: 'rename', cardId: 'card-B', name: '새 이름' })).toEqual(ok);
  expect(save.mock.lastCall?.[0][0]?.cards).toMatchObject([
    { data: { token: 'new' } },
    { name: '새 이름' },
  ]);
});

test('연결이 끊긴 평소 기기의 칸은 사라진다', () => {
  const { stage } = setup();
  const { link } = connect(stage, { accountId: 'A' });
  stage.closed(link);
  expect(stage.view().devices).toEqual([]);
});

test('실패한 칸을 닫는다', () => {
  const { stage, first } = startSwitch();
  stage.applyFailed(first.link, '실패');
  expect(stage.run({ type: 'dismiss', deviceKey: keyOf() })).toEqual(ok);
  expect(statusOf(stage)).toEqual({ kind: 'idle' });

  stage.run(switchTo('card-B'));
  stage.closed(first.link);
  vi.advanceTimersByTime(SWITCH_TIMEOUT_MS);
  expect(stage.run({ type: 'dismiss', deviceKey: keyOf() })).toEqual(ok);
  expect(stage.view().devices).toEqual([]);
});

test('상태와 로그에 토큰이 없다', () => {
  const { stage, save, logs } = setup();
  const first = connect(stage, { accountId: 'C', login: loginOf('C', 'SECRET') });
  expect(stage.run({ type: 'save', deviceKey: keyOf(), name: '비밀' })).toEqual(ok);
  save.mockImplementation(() => {
    throw new Error('SECRET');
  });
  stage.login(first.link, loginOf('C', 'SECRET-2'));
  expect(stage.run(switchTo('card-B'))).toEqual(ok);

  expect(logs).toHaveLength(1);
  expect(JSON.stringify(stage.view()) + logs.join('\n')).not.toContain('SECRET');
});
