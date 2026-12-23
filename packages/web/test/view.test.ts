import { describe, expect, test } from 'vitest';

import { columnsOf, expiryLabel, isExpired } from '../src/view';
import { card, device, stateOf } from './fakeSocket';

const NOW = 1_000_000;
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

const loginOf = (id: string) => ({ accountId: `account-${id}`, expiresAt: null });

describe('만료일 문구', () => {
  test.each([
    [0, '만료'],
    [59 * MINUTE, '1시간 안에 만료'],
    [HOUR, '1시간 남음'],
    [23 * HOUR + 59 * MINUTE, '23시간 남음'],
    [DAY, '1일 남음'],
    [13.9 * DAY, '13일 남음'],
  ])('%dms 남으면 %s', (left, label) => {
    expect(expiryLabel(NOW + left, NOW)).toBe(label);
    expect(isExpired(NOW + left, NOW)).toBe(label === '만료');
  });

  test('모르면 만료로 보지 않는다', () => {
    expect(expiryLabel(null, NOW)).toBe('만료일 모름');
    expect(isExpired(null, NOW)).toBe(false);
  });
});

describe('columnsOf', () => {
  test('다른 기기에서 쓰는 카드를 표시한다', () => {
    const state = stateOf(
      [
        device('1', { login: loginOf('a') }),
        device('2', { login: loginOf('a') }),
        device('3', { login: loginOf('a'), env: 'staging' }),
      ],
      [card('a'), card('b')],
    );
    state.drawers.push({
      app: 'cafe',
      env: 'staging',
      cards: [card('c', { accountId: 'account-a' })],
    });

    const [first, second, staging] = columnsOf(state);

    expect(first).toMatchObject({ currentCardId: 'a', unsaved: false });
    expect(first?.usedElsewhere).toEqual(new Set(['a']));
    expect(second?.usedElsewhere).toEqual(new Set(['a']));
    expect(staging?.cards.map(({ id }) => id)).toEqual(['c']);
    expect(staging?.usedElsewhere).toEqual(new Set());
  });

  test('끊긴 실패 칸의 마지막 로그인은 쓰는 중으로 세지 않는다', () => {
    const gone = { login: loginOf('a'), connected: false };
    const failed = { kind: 'failed', target: null, reason: '실패' } as const;
    const switching = { kind: 'switching', target: null } as const;
    const usedIn = (other: Parameters<typeof device>[1]) =>
      columnsOf(stateOf([device('1'), device('2', other)], [card('a')]))[0]?.usedElsewhere;

    expect(usedIn({ ...gone, status: failed })).toEqual(new Set());
    expect(usedIn({ ...gone, status: switching })).toEqual(new Set(['a']));
  });

  test('서랍에 없는 로그인은 unsaved다', () => {
    const state = stateOf([device('1', { login: loginOf('x') }), device('2')], [card('a')]);
    expect(columnsOf(state)).toMatchObject([
      { currentCardId: null, unsaved: true },
      { currentCardId: null, unsaved: false },
    ]);
  });

  test('서랍이 아직 없는 기기는 카드 없이 보인다', () => {
    const state = { ...stateOf([device('1', { login: loginOf('x') })], []), drawers: [] };
    expect(columnsOf(state)).toMatchObject([{ cards: [], unsaved: true }]);
  });
});
