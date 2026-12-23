import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';

const IMPORT = /\b(?:from|import|require)\s*\(?\s*["']([^"']+)["']/g;

// 상대경로 import를 따라가며 바깥 패키지 이름을 모은다
const externalsOf = (file: URL, seen = new Set<string>()): string[] => {
  if (seen.has(file.href)) return [];
  seen.add(file.href);
  return [...readFileSync(file, 'utf8').matchAll(IMPORT)].flatMap(([, target = '']) =>
    target.startsWith('.') ? externalsOf(new URL(target, file), seen) : [target],
  );
};

test('client.js는 react-native와 zod만 가져온다', () => {
  const externals = externalsOf(new URL('../dist/client.js', import.meta.url));
  expect([...new Set(externals)].sort()).toEqual(['react-native', 'zod']);
});
