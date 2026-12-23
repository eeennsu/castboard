import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';

import { useCastboard } from '../src/useCastboard';
import { device, FakeSocket, lastSocket, stateOf } from './fakeSocket';

beforeEach(() => {
  FakeSocket.all = [];
  vi.stubGlobal('WebSocket', FakeSocket);
  vi.useFakeTimers();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const start = () => {
  const { result } = renderHook(() => useCastboard());
  act(() => lastSocket().receive(stateOf([device('1')], [])));
  return result;
};

const pass = (ms: number) =>
  act(() => {
    vi.advanceTimersByTime(ms);
  });

test('끊기면 다시 잇고 새 state를 받는다', () => {
  const result = start();
  expect(lastSocket().url).toBe(`ws://${location.host}/web`);
  expect(result.current.online).toBe(true);

  act(() => lastSocket().close());
  expect(result.current.online).toBe(false);
  expect(result.current.state?.devices).toHaveLength(1);

  pass(1_999);
  expect(FakeSocket.all).toHaveLength(1);
  pass(1);
  expect(FakeSocket.all).toHaveLength(2);
  expect(result.current.online).toBe(false);

  act(() => lastSocket().receive(stateOf([], [])));
  expect(result.current.online).toBe(true);
  expect(result.current.state?.devices).toHaveLength(0);
});

test('끊기면 기다리던 명령이 끝난다', async () => {
  const result = start();
  const waiting = result.current.run({ type: 'dismiss', deviceKey: '1' });
  expect(lastSocket().sent).toHaveLength(1);

  act(() => lastSocket().close());

  await expect(waiting).resolves.toEqual({ ok: false, reason: '서버와 끊겼다' });
  await expect(result.current.run({ type: 'dismiss', deviceKey: '1' })).resolves.toEqual({
    ok: false,
    reason: '서버와 끊겼다',
  });
});

test('응답은 id가 같은 명령에 돌아간다', async () => {
  const result = start();
  const first = result.current.run({ type: 'remove', cardId: 'a' });
  const second = result.current.run({ type: 'remove', cardId: 'b' });
  const [a, b] = lastSocket().sent;
  if (!a || !b) throw new Error('명령을 보내지 않았다');

  act(() => {
    lastSocket().receive({ type: 'result', id: b.id, ok: false, reason: '카드를 찾지 못했다' });
    lastSocket().receive({ type: 'result', id: a.id, ok: true });
  });

  await expect(first).resolves.toEqual({ ok: true });
  await expect(second).resolves.toEqual({ ok: false, reason: '카드를 찾지 못했다' });
});

test('쓸 수 없는 카드 이름은 보내지 않는다', async () => {
  const result = start();
  for (const name of ['  ', 'a'.repeat(41)]) {
    await expect(result.current.run({ type: 'save', deviceKey: '1', name })).resolves.toMatchObject(
      { ok: false },
    );
  }
  expect(lastSocket().sent).toHaveLength(0);
});

test('화면이 사라지면 다시 잇지 않는다', () => {
  start();
  cleanup();
  pass(10_000);
  expect(FakeSocket.all).toHaveLength(1);
});
