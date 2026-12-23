import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import type { DeviceStatus } from 'castboard/protocol';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

import { App } from '../src/App';
import type { StateMessage } from '../src/useCastboard';
import { card, device, FakeSocket, lastSocket, stateOf } from './fakeSocket';

beforeEach(() => {
  FakeSocket.all = [];
  vi.stubGlobal('WebSocket', FakeSocket);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const open = (state: StateMessage) => {
  render(<App />);
  act(() => lastSocket().receive(state));
  return userEvent.setup();
};
const commands = () => lastSocket().sent.map(({ command }) => command);
const reply = async (result: { ok: true } | { ok: false; reason: string }) => {
  const id = lastSocket().sent.at(-1)?.id;
  if (id === undefined) throw new Error('보낸 명령이 없다');
  // 응답을 기다리던 코드가 이어서 바꾸는 상태까지 act 안에서 끝낸다
  await act(async () => {
    lastSocket().receive({ type: 'result', id, ...result });
    await Promise.resolve();
  });
};
const button = (name: string | RegExp) => screen.getByRole<HTMLButtonElement>('button', { name });

// jsdom은 배치를 몰라 이름과 만료일 사이의 빈칸을 넣지 않는다
const ROW_A = /^신규 회원\s*13일/;
const ROW_B = /^포인트 0원\s*13일/;
const loginOf = (id: string) => ({ accountId: `account-${id}`, expiresAt: null });
const CARDS = [card('a', { name: '신규 회원' }), card('b', { name: '포인트 0원' })];
const onCardA = (status: DeviceStatus = { kind: 'idle' }) =>
  stateOf([device('1', { login: loginOf('a'), status })], CARDS);
const onUnsaved = () => stateOf([device('1', { login: loginOf('x') })], CARDS);

test('저장된 계정 줄을 누르면 바로 전환한다', async () => {
  const user = open(onCardA());
  expect(button(ROW_A).getAttribute('aria-current')).toBe('true');
  expect(button(ROW_B).getAttribute('aria-current')).toBeNull();

  await user.click(button(ROW_B));

  expect(commands()).toEqual([
    { type: 'switch', deviceKey: '1', target: 'b', discardUnsaved: false },
  ]);
  expect(screen.queryByRole('dialog')).toBeNull();
});

test('로그아웃 상태도 계정 줄이다', async () => {
  const user = open(onCardA());
  await user.click(button('로그아웃 상태'));
  expect(commands()).toMatchObject([{ type: 'switch', target: null }]);
});

test('명령이 거절되면 그 칸에 이유가 보인다', async () => {
  const user = open(stateOf([device('1'), device('2')], CARDS));
  const second = within(screen.getByRole('region', { name: '기기 2' }));
  await user.click(second.getByRole('button', { name: ROW_A }));
  await reply({ ok: false, reason: '카드를 찾지 못했다' });

  expect(second.getByRole('status').textContent).toBe('카드를 찾지 못했다');
  const first = within(screen.getByRole('region', { name: '기기 1' }));
  expect(first.getByRole('status').textContent).toBe('');
});

describe('저장 안 한 계정이면 셋 중 고르게 한다', () => {
  const ask = async () => {
    const user = open(onUnsaved());
    await user.click(button(ROW_B));
    expect(commands()).toEqual([]);
    return { user, dialog: within(screen.getByRole('dialog')) };
  };

  test('저장이 성공한 뒤에야 전환한다', async () => {
    const { user, dialog } = await ask();
    await user.type(dialog.getByLabelText('카드 이름', { selector: 'input' }), '단골');
    await user.click(dialog.getByRole('button', { name: '이름 붙여 저장하고 전환' }));
    expect(commands()).toEqual([{ type: 'save', deviceKey: '1', name: '단골' }]);

    await reply({ ok: true });

    expect(commands()[1]).toEqual({
      type: 'switch',
      deviceKey: '1',
      target: 'b',
      discardUnsaved: false,
    });
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  test('저장이 거절되면 이유를 보이고 전환하지 않는다', async () => {
    const { user, dialog } = await ask();
    await user.type(dialog.getByLabelText('카드 이름', { selector: 'input' }), '단골{Enter}');
    await reply({ ok: false, reason: '서랍 파일에 쓰지 못했다' });

    expect(dialog.getByRole('alert').textContent).toBe('서랍 파일에 쓰지 못했다');
    expect(commands()).toHaveLength(1);
  });

  test('버리고 전환하면 저장하지 않는다', async () => {
    const { user, dialog } = await ask();
    await user.click(dialog.getByRole('button', { name: '버리고 전환' }));
    expect(commands()).toEqual([
      { type: 'switch', deviceKey: '1', target: 'b', discardUnsaved: true },
    ]);
  });

  test('취소하면 아무것도 보내지 않는다', async () => {
    const { user, dialog } = await ask();
    await user.click(dialog.getByRole('button', { name: '취소' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(commands()).toEqual([]);
  });
});

test('저장 안 한 계정을 이름 붙여 저장한다', async () => {
  const user = open(onUnsaved());
  expect(screen.getByText('account-x')).toBeTruthy();
  await user.type(screen.getByLabelText('카드 이름', { selector: 'input' }), '단골');
  await user.click(button('저장'));
  expect(commands()).toEqual([{ type: 'save', deviceKey: '1', name: '단골' }]);
});

test('만료된 카드는 누를 수 없고 이유가 보인다', () => {
  open(stateOf([device('1')], [card('a', { name: '단골', expiresAt: Date.now() - 1 })]));
  expect(button(/^단골\s*만료/).disabled).toBe(true);
  expect(screen.getByText('같은 계정으로 다시 로그인하면 되살아난다')).toBeTruthy();
});

test('전환 중인 칸은 누를 수 없다', () => {
  open(onCardA({ kind: 'switching', target: 'b' }));
  const rows = [ROW_A, ROW_B, '로그아웃 상태'].map(button);
  expect(rows.map(({ disabled }) => disabled)).toEqual([true, true, true]);
  const column = within(screen.getByRole('region', { name: '기기 1' }));
  expect(column.getByRole('status').textContent).toBe('다시 켜는 중');
});

test('끊긴 실패 칸은 다시 시도할 수 없고 닫을 수 있다', async () => {
  const status: DeviceStatus = { kind: 'failed', target: 'b', reason: '30초 안에 안 켜졌다' };
  const user = open(stateOf([device('1', { connected: false, status })], CARDS));
  expect(screen.getByText('30초 안에 안 켜졌다')).toBeTruthy();
  expect(button('다시 시도').disabled).toBe(true);

  await user.click(button('닫기'));

  expect(commands()).toEqual([{ type: 'dismiss', deviceKey: '1' }]);
});

test('다시 시도는 실패한 계정 줄을 누른 것과 같다', async () => {
  const status: DeviceStatus = { kind: 'failed', target: 'b', reason: '실패' };
  const user = open(stateOf([device('1', { login: loginOf('x'), status })], CARDS));
  await user.click(button('다시 시도'));
  await user.click(button('버리고 전환'));
  expect(commands()).toMatchObject([{ type: 'switch', target: 'b', discardUnsaved: true }]);
});

test('키보드로 삭제한다', async () => {
  const user = open(stateOf([device('1')], [card('a', { name: '단골' })]));
  await user.tab();
  expect(document.activeElement).toBe(button(/^단골\s*13일/));
  await user.tab();
  expect(document.activeElement).toBe(button('단골 메뉴'));
  await user.keyboard('{Enter}');
  const item = await screen.findByRole('menuitem', { name: '삭제' });
  await user.keyboard('{End}');
  await waitFor(() => expect(document.activeElement).toBe(item));
  await user.keyboard('{Enter}');

  const dialog = await screen.findByRole('dialog', { name: '카드 삭제' });
  const confirm = within(dialog).getByRole('button', { name: '삭제' });
  expect(commands()).toEqual([]);
  while (document.activeElement !== confirm) {
    await user.tab();
    if (!dialog.contains(document.activeElement)) throw new Error('포커스가 대화상자를 벗어났다');
  }
  await user.keyboard('{Enter}');

  expect(commands()).toEqual([{ type: 'remove', cardId: 'a' }]);
});

test('이름 바꾸기가 거절되면 그 대화상자에 이유가 보인다', async () => {
  const user = open(onCardA());
  await user.click(button('신규 회원 메뉴'));
  await user.click(await screen.findByRole('menuitem', { name: '이름 바꾸기' }));
  const dialog = within(await screen.findByRole('dialog'));
  const input = dialog.getByLabelText<HTMLInputElement>('카드 이름', { selector: 'input' });
  expect(input.value).toBe('신규 회원');
  await user.clear(input);
  await user.type(input, '새 이름{Enter}');
  expect(commands()).toEqual([{ type: 'rename', cardId: 'a', name: '새 이름' }]);

  await reply({ ok: false, reason: '카드를 찾지 못했다' });

  expect(dialog.getByRole('alert').textContent).toBe('카드를 찾지 못했다');
});

test('지금 로그인으로 덮어쓴다', async () => {
  const user = open(onUnsaved());
  await user.click(button('신규 회원 메뉴'));
  await user.click(await screen.findByRole('menuitem', { name: '지금 로그인으로 덮어쓰기' }));
  expect(commands()).toEqual([{ type: 'overwrite', deviceKey: '1', cardId: 'a' }]);
});

test('서버와 끊기면 칸을 남기고 누르지 못하게 한다', () => {
  open(onCardA());
  act(() => lastSocket().close());
  expect(screen.getByText('서버와 끊겼다. 다시 연결하는 중')).toBeTruthy();
  expect(button(ROW_B).disabled).toBe(true);
});

test('첫 state 전에는 자리표시를, 기기가 없으면 연결 방법을 보인다', () => {
  render(<App />);
  expect(screen.getByLabelText('기기를 불러오는 중')).toBeTruthy();
  act(() => lastSocket().receive(stateOf([], [])));
  expect(screen.queryByLabelText('기기를 불러오는 중')).toBeNull();
  expect(screen.getByText('연결된 기기가 없다')).toBeTruthy();
  expect(screen.getByText(/connectCastboard\(/)).toBeTruthy();
});
