import { once } from 'node:events';
import { readFile } from 'node:fs/promises';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { extname, join, resolve, sep } from 'node:path';
import type { Duplex } from 'node:stream';
import { WebSocketServer, type WebSocket } from 'ws';
import { z } from 'zod';

import {
  APP_PATH,
  appMessageSchema,
  parseMessage,
  WEB_PATH,
  webRequestSchema,
  type WebMessage,
} from '../protocol';
import { loadDrawers, saveDrawers } from './drawerFile';
import { isAppOrigin, isWebRequest } from './origin';
import { createStage, type AppLink, type Stage } from './stage';

const HOST = '127.0.0.1';
const TEXT_TYPE = 'text/plain; charset=utf-8';
const CONTENT_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
};

const requestIdSchema = z.object({ id: z.number() });

// 폴더 밖을 가리키거나 읽을 수 없는 주소면 null
const resolveFile = (root: string, url: string): string | null => {
  try {
    const pathname = decodeURIComponent(new URL(url, `http://${HOST}`).pathname);
    const file = join(root, pathname === '/' ? 'index.html' : pathname);
    return file.startsWith(root + sep) ? file : null;
  } catch {
    return null;
  }
};

const serveFile = async (
  root: string,
  { url = '/' }: IncomingMessage,
  response: ServerResponse,
) => {
  const file = resolveFile(root, url);
  const body = file && (await readFile(file).catch(() => null));
  if (file && body) {
    const type = CONTENT_TYPES[extname(file)] ?? 'application/octet-stream';
    response.writeHead(200, { 'content-type': type }).end(body);
    return;
  }
  const isIndex = file === join(root, 'index.html');
  response
    .writeHead(404, { 'content-type': TEXT_TYPE })
    .end(isIndex ? '웹 화면이 없다. pnpm build를 먼저 돌린다' : '파일이 없다');
};

const onText = (socket: WebSocket, listener: (text: string) => void) => {
  // binaryType을 바꾸지 않아 늘 Buffer로 온다
  socket.on('message', (data: Buffer) => listener(data.toString()));
};

const serveApp = (stage: Stage, socket: WebSocket) => {
  const link: AppLink = {
    send: (command) => socket.send(JSON.stringify(command)),
    close: (code, reason) => socket.close(code, reason),
  };
  let isGreeted = false;
  onText(socket, (text) => {
    const message = parseMessage(appMessageSchema, text);
    if (!message.ok) return link.send({ type: 'error', reason: message.reason });
    const { value } = message;
    if (value.type === 'hello') {
      isGreeted = true;
      return stage.hello(link, value);
    }
    if (!isGreeted) return link.send({ type: 'error', reason: '첫 메시지는 hello여야 한다' });
    if (value.type === 'login') return stage.login(link, value.login);
    stage.applyFailed(link, value.reason);
  });
  socket.on('close', () => stage.closed(link));
};

const serveWeb = (stage: Stage, socket: WebSocket) => {
  const send = (message: WebMessage) => socket.send(JSON.stringify(message));
  onText(socket, (text) => {
    const request = parseMessage(webRequestSchema, text);
    if (!request.ok) {
      const readable = parseMessage(requestIdSchema, text);
      if (readable.ok) {
        send({ type: 'result', id: readable.value.id, ok: false, reason: request.reason });
      }
      return;
    }
    const { id, command } = request.value;
    const result = stage.run(command);
    send(
      result.ok
        ? { type: 'result', id, ok: true }
        : { type: 'result', id, ok: false, reason: result.reason },
    );
  });
  send(stage.view());
};

const refuse = (socket: Duplex) => {
  socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\nContent-Length: 0\r\n\r\n', () =>
    socket.destroy(),
  );
};

export const startServer = async (options: {
  port: number;
  drawerFile: string;
  webDir: string;
  log: (line: string) => void;
}): Promise<{ port: number; close: () => Promise<void> }> => {
  const { drawerFile, log } = options;
  const root = resolve(options.webDir);
  const apps = new WebSocketServer({ noServer: true });
  const webs = new WebSocketServer({ noServer: true });

  const stage = createStage({
    drawers: loadDrawers(drawerFile),
    save: (drawers) => saveDrawers(drawerFile, drawers),
    onChange: () => {
      const state = JSON.stringify(stage.view());
      for (const socket of webs.clients) socket.send(state);
    },
    log,
  });

  const server = createServer((request, response) => void serveFile(root, request, response));
  server.listen(options.port, HOST);
  await once(server, 'listening');
  const address = server.address();
  if (address === null || typeof address === 'string') throw new Error('서버의 포트를 알 수 없다');
  const { port } = address;

  const accept = (request: IncomingMessage) => {
    const { url, headers } = request;
    if (url === APP_PATH && isAppOrigin(headers.origin, port))
      return { sockets: apps, serve: serveApp };
    if (url === WEB_PATH && isWebRequest(headers, port)) return { sockets: webs, serve: serveWeb };
    return null;
  };

  server.on('upgrade', (request, socket, head) => {
    // 듣는 곳이 없으면 끊긴 연결의 error가 서버를 죽인다
    socket.on('error', () => socket.destroy());
    const accepted = accept(request);
    if (!accepted) return refuse(socket);
    accepted.sockets.handleUpgrade(request, socket, head, (webSocket) => {
      webSocket.on('error', (error) => log(`연결 오류: ${error.message}`));
      accepted.serve(stage, webSocket);
    });
  });

  return {
    port,
    close: async () => {
      const closed = once(server, 'close');
      server.close();
      // server.close는 WebSocket으로 바뀐 연결을 끊지 않고 끝나기만 기다린다
      for (const socket of [...apps.clients, ...webs.clients]) socket.terminate();
      server.closeAllConnections();
      await closed;
    },
  };
};
