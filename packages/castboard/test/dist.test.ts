import { existsSync, readFileSync } from 'node:fs';
import { expect, test } from 'vitest';

import manifest from '../package.json' with { type: 'json' };

const IMPORT = /\b(?:from|import|require)\s*\(?\s*["']([^"']+)["']/g;

const importsOf = (code: string) => [...code.matchAll(IMPORT)].map(([, target = '']) => target);

// 상대경로 import를 따라가며 파일 내용을 모은다
const readTree = (file: URL, seen = new Set<string>()): string[] => {
  if (seen.has(file.href)) return [];
  seen.add(file.href);
  const code = readFileSync(file, 'utf8');
  const local = importsOf(code).filter((target) => target.startsWith('.'));
  return [code, ...local.flatMap((target) => readTree(new URL(target, file), seen))];
};

const clientCode = readTree(new URL('../dist/client.js', import.meta.url));

// zod를 외부로 두면 RN CLI의 번들이 zod의 export * as 구문에서 깨진다
test('client.js는 react-native만 가져온다', () => {
  const externals = clientCode.flatMap(importsOf).filter((target) => !target.startsWith('.'));
  expect([...new Set(externals)]).toEqual(['react-native']);
});

// Metro의 package exports를 끈 앱은 exports 대신 main을 읽는다
test('main과 types가 있는 파일을 가리킨다', () => {
  const { main, types } = manifest;
  expect([main, types]).toEqual(['./dist/client.js', './dist/client.d.ts']);
  for (const file of [main, types]) {
    expect(existsSync(new URL(`../${file}`, import.meta.url))).toBe(true);
  }
});

// RN CLI의 기본 Babel 프리셋이 변환하지 못한다
test('client.js에 export * as 구문이 없다', () => {
  expect(clientCode.filter((code) => /export\s*\*\s*as\b/.test(code))).toHaveLength(0);
});
