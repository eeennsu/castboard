import { expect, test } from 'vitest';

import { appMessageSchema, parseMessage, webRequestSchema } from '../src/protocol';

const NESTING = 20_000;

const hello = {
  type: 'hello',
  app: 'cafe',
  env: 'development',
  bootId: 'b1',
  platform: 'ios',
  device: { id: 'd1', name: 'iPhone 17' },
  login: null,
};

test('로그아웃 상태의 hello를 읽는다', () => {
  expect(parseMessage(appMessageSchema, JSON.stringify(hello))).toEqual({ ok: true, value: hello });
});

test('data가 null인 로그인은 받지 않는다', () => {
  const login = { accountId: 'a', expiresAt: null, data: null };
  expect(parseMessage(appMessageSchema, JSON.stringify({ type: 'login', login })).ok).toBe(false);
});

test('거절 이유에 받은 값이 나오지 않는다', () => {
  const login = { accountId: 1, expiresAt: 'SECRET-1', data: { token: 'SECRET-2' } };
  const result = parseMessage(appMessageSchema, JSON.stringify({ type: 'login', login }));
  expect(result).toMatchObject({
    ok: false,
    reason: expect.stringContaining('login.accountId') as unknown,
  });
  expect(JSON.stringify(result)).not.toContain('SECRET');
});

test('모르는 종류와 JSON이 아닌 글은 예외 없이 거절한다', () => {
  expect(parseMessage(appMessageSchema, '{"type":"later"}').ok).toBe(false);
  expect(parseMessage(appMessageSchema, 'nope')).toEqual({ ok: false, reason: 'JSON이 아니다' });
});

test('너무 깊게 중첩된 글은 예외 없이 거절한다', () => {
  const data = '['.repeat(NESTING) + ']'.repeat(NESTING);
  const text = `{"type":"login","login":{"accountId":"a","expiresAt":null,"data":${data}}}`;
  expect(parseMessage(appMessageSchema, text)).toEqual({
    ok: false,
    reason: '메시지를 읽지 못했다',
  });
});

const parseRename = (name: string) => {
  const command = { type: 'rename', cardId: 'c', name };
  return parseMessage(webRequestSchema, JSON.stringify({ id: 1, command }));
};

test('공백뿐인 카드 이름은 받지 않는다', () => {
  expect(parseRename('  ').ok).toBe(false);
});

test('카드 이름은 앞뒤 공백을 떼고 40자까지 받는다', () => {
  expect(parseRename(' ab ')).toMatchObject({ ok: true, value: { command: { name: 'ab' } } });
  expect(parseRename('가'.repeat(40)).ok).toBe(true);
  expect(parseRename('가'.repeat(41)).ok).toBe(false);
});
