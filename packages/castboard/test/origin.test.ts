import { expect, test } from 'vitest';

import { PORT } from '../src/protocol';
import { isAppOrigin, isWebRequest } from '../src/server/origin';

test.each([
  [undefined, true],
  ['http://10.0.2.2:4747', true],
  ['http://127.0.0.1:4747', true],
  ['http://localhost:4747', true],
  ['http://evil.test', false],
  ['http://localhost:3000', false],
  ['null', false],
])('앱 연결의 출처 %s → %s', (origin, allowed) => {
  expect(isAppOrigin(origin, PORT)).toBe(allowed);
});

test.each([
  ['http://localhost:4747', 'localhost:4747', true],
  ['http://127.0.0.1:4747', '127.0.0.1:4747', true],
  [undefined, '127.0.0.1:4747', false],
  ['http://10.0.2.2:4747', '10.0.2.2:4747', false],
  ['http://10.0.2.2:4747', '127.0.0.1:4747', false],
  ['http://127.0.0.1:4747', 'evil.test:4747', false],
  ['http://127.0.0.1:4747', undefined, false],
])('웹 연결의 출처 %s, host %s → %s', (origin, host, allowed) => {
  expect(isWebRequest({ origin, host }, PORT)).toBe(allowed);
});
