import { afterEach, beforeEach, expect, test, vi } from 'vitest';

import {
  addCard,
  cardsIn,
  findCard,
  overwriteCard,
  refreshCard,
  removeCard,
  renameCard,
  type Drawer,
  type Result,
} from '../src/server/drawers';

const SAVED_AT = 1_000;
const LATER = 2_000;

const place = { app: 'cafe', env: 'development' };
const staging = { app: 'cafe', env: 'staging' };

const login = (accountId: string, expiresAt: number | null = null, token = 't') => ({
  accountId,
  expiresAt,
  data: { token },
});

const unwrap = <T>(result: Result<T>): T => {
  if (!result.ok) throw new Error(result.reason);
  return result.value;
};

const add = (drawers: Drawer[], name: string, ...args: Parameters<typeof login>) =>
  unwrap(addCard(drawers, place, name, login(...args)));

const cardId = (drawers: Drawer[], name: string) => {
  const card = cardsIn(drawers, place).find((item) => item.name === name);
  if (!card) throw new Error(`${name} 카드가 없다`);
  return card.id;
};

beforeEach(() => {
  vi.useFakeTimers({ now: SAVED_AT });
});

afterEach(() => {
  vi.useRealTimers();
});

test('같은 앱이라도 환경이 다르면 다른 서랍이다', () => {
  const drawers = add([], '신규 회원', 'a');
  expect(cardsIn(drawers, place)).toHaveLength(1);
  expect(cardsIn(drawers, staging)).toEqual([]);
  const both = unwrap(addCard(drawers, staging, '스테이징 회원', login('a')));
  expect(cardsIn(both, place)).toEqual(cardsIn(drawers, place));
  expect(cardsIn(both, staging)).toHaveLength(1);
});

test('한 서랍에서 계정 하나에 카드도 하나다', () => {
  const drawers = add([], '신규 회원', 'a');
  expect(addCard(drawers, place, '다른 이름', login('a'))).toEqual({
    ok: false,
    reason: '이미 "신규 회원" 카드에 있는 계정이다',
  });
});

test.each([
  [100, 200],
  [200, 200],
])('새 만료일이 늦거나 같으면 카드를 고친다 (%s → %s)', (before, after) => {
  const drawers = add([], '신규 회원', 'a', before, 'old');
  vi.setSystemTime(LATER);
  const refreshed = refreshCard(drawers, place, login('a', after, 'new'));
  expect(cardsIn(refreshed, place)).toEqual([
    {
      id: cardId(drawers, '신규 회원'),
      name: '신규 회원',
      accountId: 'a',
      expiresAt: after,
      savedAt: SAVED_AT,
      data: { token: 'new' },
    },
  ]);
});

test('새 만료일이 더 이르면 고치지 않는다', () => {
  const drawers = add([], '신규 회원', 'a', 200, 'old');
  expect(refreshCard(drawers, place, login('a', 100, 'new'))).toBe(drawers);
});

test.each([
  [null, 100],
  [100, null],
])('한쪽 만료일을 모르면 고친다 (%s → %s)', (before, after) => {
  const drawers = add([], '신규 회원', 'a', before, 'old');
  const refreshed = refreshCard(drawers, place, login('a', after, 'new'));
  expect(cardsIn(refreshed, place)).toMatchObject([{ expiresAt: after, data: { token: 'new' } }]);
});

test('같은 값이면 받은 배열을 그대로 돌려준다', () => {
  const drawers = add([], '신규 회원', 'a', 100);
  expect(refreshCard(drawers, place, login('a', 100))).toBe(drawers);
});

test('서랍에 없는 계정이면 받은 배열을 그대로 돌려준다', () => {
  const drawers = add([], '신규 회원', 'a', 100);
  expect(refreshCard(drawers, place, login('b', 200))).toBe(drawers);
  expect(refreshCard(drawers, staging, login('a', 200))).toBe(drawers);
});

test('다른 카드에 있는 계정으로는 덮어쓰지 못한다', () => {
  const drawers = add(add([], '신규 회원', 'a'), '포인트 0원', 'b');
  expect(overwriteCard(drawers, place, cardId(drawers, '신규 회원'), login('b'))).toEqual({
    ok: false,
    reason: '이미 "포인트 0원" 카드에 있는 계정이다',
  });
});

test('덮어쓰면 계정·만료일·data·savedAt이 바뀌고 이름은 남는다', () => {
  const drawers = add([], '신규 회원', 'a', 100, 'old');
  const id = cardId(drawers, '신규 회원');
  vi.setSystemTime(LATER);
  const overwritten = unwrap(overwriteCard(drawers, place, id, login('b', 50, 'new')));
  expect(findCard(overwritten, id)).toEqual({
    id,
    name: '신규 회원',
    accountId: 'b',
    expiresAt: 50,
    savedAt: LATER,
    data: { token: 'new' },
  });
});

test('다른 서랍의 카드는 덮어쓰지 못한다', () => {
  const drawers = add([], '신규 회원', 'a');
  expect(overwriteCard(drawers, staging, cardId(drawers, '신규 회원'), login('b'))).toEqual({
    ok: false,
    reason: '카드를 찾지 못했다',
  });
});

test('고른 카드만 이름을 바꾸고 지운다', () => {
  const drawers = add(add([], '신규 회원', 'a'), '포인트 0원', 'b');
  const id = cardId(drawers, '신규 회원');
  const renamed = unwrap(renameCard(drawers, id, '기존 회원'));
  expect(findCard(renamed, id)).toEqual({ ...findCard(drawers, id), name: '기존 회원' });
  expect(cardsIn(renamed, place).map(({ name }) => name)).toEqual(['기존 회원', '포인트 0원']);
  const removed = unwrap(removeCard(drawers, id));
  expect(cardsIn(removed, place).map(({ name }) => name)).toEqual(['포인트 0원']);
});

test('없는 카드는 이름을 바꾸거나 지우지 못한다', () => {
  const notFound = { ok: false, reason: '카드를 찾지 못했다' };
  expect(renameCard([], 'none', '이름')).toEqual(notFound);
  expect(removeCard([], 'none')).toEqual(notFound);
});
