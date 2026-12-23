import { chmodSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { z } from 'zod';

import { cardNameSchema, loginSchema, placeSchema } from '../protocol';
import type { Drawer } from './drawers';

const VERSION = 1;
const DIR_MODE = 0o700;
const FILE_MODE = 0o600;

const cardSchema = loginSchema.extend({
  id: z.string(),
  name: cardNameSchema,
  savedAt: z.number(),
});
const fileSchema = z.object({
  version: z.literal(VERSION),
  drawers: z.array(placeSchema.extend({ cards: z.array(cardSchema) })),
});

const readText = (file: string): string | null => {
  try {
    return readFileSync(file, 'utf8');
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT') return null;
    throw new Error(`서랍 파일을 읽을 수 없다: ${file}`, { cause: error });
  }
};

const parseJson = (file: string, text: string): unknown => {
  try {
    return JSON.parse(text);
  } catch {
    // 원래 오류에는 파일 내용(토큰) 조각이 섞일 수 있어 cause로도 넘기지 않는다
    throw new Error(`서랍 파일이 JSON이 아니다: ${file}`);
  }
};

const validate = (file: string, value: unknown) => {
  try {
    return fileSchema.safeParse(value);
  } catch {
    // 깊게 중첩된 값이면 z.json()이 재귀하다 RangeError를 던진다
    throw new Error(`서랍 파일을 검사하지 못했다: ${file}`);
  }
};

export const loadDrawers = (file: string): Drawer[] => {
  const text = readText(file);
  if (text === null) return [];
  const result = validate(file, parseJson(file, text));
  if (result.success) return result.data.drawers;
  const fields = result.error.issues.map(({ path }) => path.join('.') || '(최상위)').join(', ');
  throw new Error(`서랍 파일의 모양이 다르다: ${file} (${fields})`);
};

export const saveDrawers = (file: string, drawers: Drawer[]): void => {
  const dir = dirname(file);
  const temporary = `${file}.tmp`;
  mkdirSync(dir, { recursive: true });
  // mkdir의 mode는 이미 있던 폴더에 적용되지 않는다
  chmodSync(dir, DIR_MODE);
  // writeFile의 mode는 이미 있던 임시 파일에 적용되지 않는다
  rmSync(temporary, { force: true });
  writeFileSync(temporary, JSON.stringify({ version: VERSION, drawers }, null, 2), {
    mode: FILE_MODE,
    flush: true,
  });
  renameSync(temporary, file);
};
