import { subscribe } from 'node:diagnostics_channel';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { parseArgs } from 'node:util';

import { startCafeServer } from './server.ts';

const PORT = 4750;

const { values } = parseArgs({
  options: {
    'refresh-delay': { type: 'string', default: '0' },
    'rotate': { type: 'boolean', default: false },
  },
});

if (!/^\d+$/.test(values['refresh-delay'])) {
  console.error('--refresh-delay에는 0 이상의 정수(ms)를 넣는다');
  process.exit(1);
}

// 시각은 요청이 온 때다. 응답을 늦추는 동안 앱이 끊은 요청도 남도록 finish 대신 close에서 적는다
subscribe('http.server.request.start', (message) => {
  const { request, response } = message as { request: IncomingMessage; response: ServerResponse };
  const receivedAt = new Date().toISOString();
  response.once('close', () => {
    const path = request.url?.split('?')[0];
    const status = response.writableFinished ? response.statusCode : '끊김';
    const accountId = response.getHeader('x-account-id') ?? '-';
    console.info(`${receivedAt} ${request.method} ${path} ${status} ${String(accountId)}`);
  });
});

const { port } = await startCafeServer({
  port: PORT,
  refreshDelayMs: Number(values['refresh-delay']),
  rotate: values.rotate,
});
console.info(`카페 로그인 서버: http://127.0.0.1:${port}`);
