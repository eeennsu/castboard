import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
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
  vi.useRealTimers();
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
const update = (state: StateMessage) => act(() => lastSocket().receive(state));
const button = (name: string | RegExp) => screen.getByRole<HTMLButtonElement>('button', { name });
// 계정 줄은 초점을 잃지 않게 aria-disabled로 잠근다
const isLocked = (element: HTMLElement) => element.matches(':disabled, [aria-disabled="true"]');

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

  expect(second.getByRole('alert').textContent).toBe('카드를 찾지 못했다');
  const first = within(screen.getByRole('region', { name: '기기 1' }));
  expect(first.queryByRole('alert')).toBeNull();
});

describe('거절된 이유를 지운다', () => {
  const REASON = '카드를 찾지 못했다';
  const rejectSwitch = async () => {
    const user = open(onCardA());
    await user.click(button(ROW_B));
    await reply({ ok: false, reason: REASON });
    expect(screen.getByText(REASON)).toBeTruthy();
    return user;
  };

  test('닫기를 누르면', async () => {
    const user = await rejectSwitch();
    await user.click(button('닫기'));
    expect(screen.queryByText(REASON)).toBeNull();
    expect(commands()).toHaveLength(1);
  });

  test('기기 상태가 바뀌면', async () => {
    await rejectSwitch();
    update(onCardA());
    expect(screen.getByText(REASON)).toBeTruthy();
    update(onCardA({ kind: 'switched', target: 'a' }));
    expect(screen.queryByText(REASON)).toBeNull();
  });

  test('로그인한 계정이 바뀌면', async () => {
    await rejectSwitch();
    update(stateOf([device('1', { login: loginOf('b') })], CARDS));
    expect(screen.queryByText(REASON)).toBeNull();
  });

  test('다시 연결되면', async () => {
    vi.useFakeTimers();
    render(<App />);
    update(onCardA());
    fireEvent.click(button(ROW_B));
    await act(async () => {
      lastSocket().close();
      await Promise.resolve();
    });
    expect(screen.getByText('서버와 끊겼다')).toBeTruthy();

    act(() => {
      vi.advanceTimersByTime(2_000);
    });
    update(onCardA());
    expect(screen.queryByText('서버와 끊겼다')).toBeNull();
  });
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

  const SAVED = [...CARDS, card('x', { name: '단골' })];
  const startSaving = async () => {
    const asked = await ask();
    await asked.user.type(
      asked.dialog.getByLabelText('카드 이름', { selector: 'input' }),
      '단골{Enter}',
    );
    return asked;
  };

  test('열린 동안 다른 계정으로 로그인하면 닫고 다시 열지 않는다', async () => {
    const { dialog } = await ask();
    expect(dialog.getByText('account-x')).toBeTruthy();
    update(stateOf([device('1', { login: loginOf('y') })], CARDS));
    expect(screen.queryByRole('dialog')).toBeNull();
    update(onUnsaved());
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  test('다른 창에서 그 계정을 저장하면 닫고 전환하지 않는다', async () => {
    await ask();
    update(stateOf([device('1', { login: loginOf('x') })], SAVED));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(commands()).toEqual([]);
  });

  test('자기가 저장한 state가 응답보다 먼저 와도 전환한다', async () => {
    await startSaving();
    update(stateOf([device('1', { login: loginOf('x') })], SAVED));
    expect(screen.queryByRole('dialog')).toBeNull();
    await reply({ ok: true });
    expect(commands()).toMatchObject([
      { type: 'save' },
      { type: 'switch', target: 'b', discardUnsaved: false },
    ]);
  });

  test('저장을 기다리는 중에 취소하면 전환하지 않는다', async () => {
    const { user, dialog } = await startSaving();
    await user.click(dialog.getByRole('button', { name: '취소' }));
    await reply({ ok: true });
    expect(commands()).toMatchObject([{ type: 'save' }]);
  });
});

test('서버와 끊기면 열린 대화상자의 명령만 잠근다', async () => {
  const user = open(onUnsaved());
  const lockedIn = () =>
    within(screen.getByRole('dialog'))
      .getAllByRole('button')
      .filter(isLocked)
      .map(({ textContent }) => textContent);

  await user.click(button(ROW_B));
  expect(lockedIn()).toEqual([]);
  act(() => lastSocket().close());
  expect(lockedIn()).toEqual(['이름 붙여 저장하고 전환', '버리고 전환']);
  await user.click(button('취소'));
  expect(screen.queryByRole('dialog')).toBeNull();
});

test.each([
  ['이름 바꾸기', '이름 바꾸기'],
  ['삭제', '삭제'],
])('서버와 끊기면 %s 대화상자의 명령을 잠근다', async (item, command) => {
  const user = open(onCardA());
  await user.click(button('신규 회원 메뉴'));
  await user.click(await screen.findByRole('menuitem', { name: item }));
  const dialog = within(await screen.findByRole('dialog'));
  act(() => lastSocket().close());
  expect(isLocked(dialog.getByRole('button', { name: command }))).toBe(true);
  expect(isLocked(dialog.getByRole('button', { name: '취소' }))).toBe(false);
});

test('저장 안 한 계정을 이름 붙여 저장한다', async () => {
  const user = open(onUnsaved());
  expect(screen.getByText('account-x')).toBeTruthy();
  await user.type(screen.getByLabelText('카드 이름', { selector: 'input' }), '단골');
  await user.click(button('저장'));
  expect(commands()).toEqual([{ type: 'save', deviceKey: '1', name: '단골' }]);
});

test('만료된 카드는 누를 수 없고 이유가 보인다', async () => {
  const user = open(
    stateOf([device('1')], [card('a', { name: '단골', expiresAt: Date.now() - 1 })]),
  );
  expect(isLocked(button(/^단골\s*만료/))).toBe(true);
  expect(screen.getByText('같은 계정으로 다시 로그인하면 되살아난다')).toBeTruthy();
  await user.click(button(/^단골\s*만료/));
  expect(commands()).toEqual([]);
});

test('실패한 대상 카드가 만료됐으면 다시 시도할 수 없다', () => {
  const status: DeviceStatus = { kind: 'failed', target: 'a', reason: '실패' };
  open(stateOf([device('1', { status })], [card('a', { expiresAt: Date.now() - 1 })]));
  expect(button('다시 시도').disabled).toBe(true);
});

test('키보드로 전환해도 초점이 그 줄에 남는다', async () => {
  const user = open(onCardA());
  button(ROW_B).focus();
  await user.keyboard('{Enter}');
  update(onCardA({ kind: 'switching', target: 'b' }));
  expect(document.activeElement).toBe(button(ROW_B));
  await user.keyboard('{Enter}');
  expect(commands()).toHaveLength(1);
});

test('초점이 있던 버튼이 사라지면 그 칸으로 초점을 옮긴다', async () => {
  const user = open(onCardA({ kind: 'failed', target: 'b', reason: '실패' }));
  button('다시 시도').focus();
  await user.keyboard('{Enter}');
  update(onCardA({ kind: 'switching', target: 'b' }));
  const column = screen.getByRole('region', { name: '기기 1' });
  await waitFor(() => expect(document.activeElement).toBe(column));
});

test('초점이 다른 곳에 있으면 옮기지 않는다', async () => {
  open(onCardA({ kind: 'failed', target: 'b', reason: '실패' }));
  update(onCardA());
  await new Promise((resolve) => setTimeout(resolve, 20));
  expect(document.activeElement).toBe(document.body);
});

test('전환 중인 칸은 누를 수 없다', () => {
  open(onCardA({ kind: 'switching', target: 'b' }));
  const rows = [ROW_A, ROW_B, '로그아웃 상태'].map(button);
  expect(rows.map(isLocked)).toEqual([true, true, true]);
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
  // 메뉴는 열린 뒤에 첫 항목으로 초점을 옮긴다. 그 전에 누른 End는 덮인다
  const firstItem = screen.getByRole('menuitem', { name: '이름 바꾸기' });
  await waitFor(() => expect(document.activeElement).toBe(firstItem));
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

  update(stateOf([device('1')], []));
  await reply({ ok: true });
  const column = screen.getByRole('region', { name: '기기 1' });
  await waitFor(() => expect(column.contains(document.activeElement)).toBe(true));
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
  expect(isLocked(button(ROW_B))).toBe(true);
});

test('첫 state 전에는 자리표시를, 기기가 없으면 연결 방법을 보인다', () => {
  render(<App />);
  expect(screen.getByLabelText('기기를 불러오는 중')).toBeTruthy();
  act(() => lastSocket().receive(stateOf([], [])));
  expect(screen.queryByLabelText('기기를 불러오는 중')).toBeNull();
  expect(screen.getByText('연결된 기기가 없다')).toBeTruthy();
  expect(screen.getByText(/connectCastboard\(/)).toBeTruthy();
});
