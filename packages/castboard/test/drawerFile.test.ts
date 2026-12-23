import {
  chmodSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, expect, test } from 'vitest';

import { loadDrawers, saveDrawers } from '../src/server/drawerFile';
import type { Drawer } from '../src/server/drawers';

const drawers: Drawer[] = [
  {
    app: 'cafe',
    env: 'development',
    cards: [
      {
        id: 'c1',
        name: '신규 회원',
        accountId: 'a',
        expiresAt: null,
        savedAt: 1,
        data: { token: 't', nested: [1, null, true] },
      },
    ],
  },
];

let root: string;
let file: string;

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'castboard-'));
  file = join(root, 'home', 'drawers.json');
});

afterEach(() => {
  rmSync(root, { recursive: true });
});

const writeRaw = (text: string) => {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, text);
};

const loadError = () => {
  try {
    loadDrawers(file);
  } catch (error) {
    return error;
  }
  throw new Error('던지지 않았다');
};

test('파일이 없으면 빈 서랍이다', () => {
  expect(loadDrawers(file)).toEqual([]);
});

test('없던 폴더에 저장하고 그대로 읽는다', () => {
  saveDrawers(file, drawers);
  expect(loadDrawers(file)).toEqual(drawers);
});

test.skipIf(process.platform === 'win32')('폴더 0700, 파일 0600이다(윈도우 제외)', () => {
  mkdirSync(dirname(file));
  chmodSync(dirname(file), 0o755);
  saveDrawers(file, drawers);
  expect(statSync(dirname(file)).mode & 0o777).toBe(0o700);
  expect(statSync(file).mode & 0o777).toBe(0o600);
});

test.skipIf(process.platform === 'win32')(
  '권한이 열린 임시 파일이 남아 있어도 0600으로 저장한다(윈도우 제외)',
  () => {
    mkdirSync(dirname(file));
    writeFileSync(`${file}.tmp`, '');
    chmodSync(`${file}.tmp`, 0o644);
    saveDrawers(file, drawers);
    expect(statSync(file).mode & 0o777).toBe(0o600);
  },
);

test('카드 이름이 40자를 넘는 파일은 경로를 담아 던진다', () => {
  const card = { ...drawers[0]?.cards[0], name: '가'.repeat(41) };
  writeRaw(JSON.stringify({ version: 1, drawers: [{ ...drawers[0], cards: [card] }] }));
  expect(() => loadDrawers(file)).toThrow(file);
});

test('깨진 파일이면 경로를 담아 던지고 파일을 바꾸지 않는다', () => {
  writeRaw('{');
  expect(() => loadDrawers(file)).toThrow(file);
  expect(readFileSync(file, 'utf8')).toBe('{');
});

test('파일이 아니라 폴더면 경로를 담아 던진다', () => {
  mkdirSync(file, { recursive: true });
  expect(() => loadDrawers(file)).toThrow(file);
});

test('깨진 파일의 오류에 파일 내용이 나오지 않는다', () => {
  writeRaw('SECRET');
  const error = loadError();
  expect(String(error)).not.toContain('SECRET');
  // cause로 달린 원래 오류도 로그에 찍힌다
  expect(error).not.toHaveProperty('cause');
});

test('모양이 다른 파일의 오류에 토큰이 나오지 않는다', () => {
  const card = { ...drawers[0]?.cards[0], name: 1, data: { token: 'SECRET' } };
  writeRaw(JSON.stringify({ version: 1, drawers: [{ ...drawers[0], cards: [card] }] }));
  const error = loadError();
  expect(String(error)).toContain(file);
  expect(String(error)).toContain('drawers.0.cards.0.name');
  expect(String(error)).not.toContain('SECRET');
  expect(error).not.toHaveProperty('cause');
});

test('너무 깊게 중첩된 파일이면 경로를 담아 던지고 원래 오류는 싣지 않는다', () => {
  const depth = 100_000;
  const data = '['.repeat(depth) + ']'.repeat(depth);
  const text = JSON.stringify({ version: 1, drawers });
  writeRaw(text.replace('{"token":"t","nested":[1,null,true]}', data));
  const error = loadError();
  expect(String(error)).toContain(file);
  expect(String(error)).not.toContain('call stack');
  expect(error).not.toHaveProperty('cause');
});

test('저장이 끝나면 임시 파일이 남지 않는다', () => {
  saveDrawers(file, drawers);
  expect(readdirSync(dirname(file))).toEqual(['drawers.json']);
});

test('쓰다 실패하면 원래 파일이 그대로다', () => {
  saveDrawers(file, drawers);
  const before = readFileSync(file, 'utf8');
  mkdirSync(`${file}.tmp`);
  expect(() => saveDrawers(file, [])).toThrow();
  expect(readFileSync(file, 'utf8')).toBe(before);
});
