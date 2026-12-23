#!/usr/bin/env node
import { homedir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { PORT } from './protocol';
import { startServer } from './server/server';

const ADDRESS = `http://127.0.0.1:${PORT}`;

const describe = (error: unknown) => {
  if (!(error instanceof Error)) return String(error);
  if ('code' in error && error.code === 'EADDRINUSE') {
    return `${PORT} 포트를 이미 쓰고 있다. castboard가 떠 있다면 ${ADDRESS} 을 연다`;
  }
  return error.message;
};

try {
  await startServer({
    port: PORT,
    drawerFile: join(homedir(), '.castboard', 'drawers.json'),
    webDir: fileURLToPath(new URL('../web-dist', import.meta.url)),
    log: console.warn,
  });
  console.info(`castboard: ${ADDRESS}`);
} catch (error) {
  console.error(describe(error));
  process.exitCode = 1;
}
