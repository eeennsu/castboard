import { once } from 'node:events';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { json } from 'node:stream/consumers';
import { setTimeout as sleep } from 'node:timers/promises';

import { ACCOUNTS } from './accounts.ts';
import { issueToken, verifyToken } from './tokens.ts';

export type Session = {
  accountId: string;
  accessToken: string;
  refreshToken: string;
  refreshExpiresAt: number;
};

const ACCESS_TTL_MS = 60_000;
const REFRESH_TTL_MS = 14 * 24 * 60 * 60_000;

const createSession = (accountId: string): Session => {
  const refreshExpiresAt = Date.now() + REFRESH_TTL_MS;
  return {
    accountId,
    accessToken: issueToken(accountId, 'access', Date.now() + ACCESS_TTL_MS),
    refreshToken: issueToken(accountId, 'refresh', refreshExpiresAt),
    refreshExpiresAt,
  };
};

const readBody = async (request: IncomingMessage): Promise<Record<string, unknown>> => {
  try {
    const body: unknown = await json(request);
    return typeof body === 'object' && body !== null ? { ...body } : {};
  } catch {
    return {};
  }
};

const send = (response: ServerResponse, status: number, body: unknown) => {
  response.writeHead(status, { 'content-type': 'application/json; charset=utf-8' });
  response.end(JSON.stringify(body));
};

export const startCafeServer = async (options: {
  port: number;
  refreshDelayMs: number;
  rotate: boolean;
}): Promise<{ port: number; close: () => Promise<void> }> => {
  const revokedJtis = new Set<string>();

  const handleLogin = async (request: IncomingMessage, response: ServerResponse) => {
    const { email, password } = await readBody(request);
    if (typeof email !== 'string' || typeof password !== 'string') {
      return send(response, 400, { message: '본문이 올바르지 않다' });
    }
    const account = ACCOUNTS.find((item) => item.email === email && item.password === password);
    if (!account) return send(response, 401, { message: '이메일이나 비밀번호가 틀렸다' });

    // main.ts의 요청 로그가 읽는 값이고 API 계약이 아니다
    response.setHeader('x-account-id', account.profile.accountId);
    send(response, 200, createSession(account.profile.accountId));
  };

  const handleRefresh = async (request: IncomingMessage, response: ServerResponse) => {
    const { refreshToken } = await readBody(request);
    if (typeof refreshToken !== 'string') {
      return send(response, 400, { message: '본문이 올바르지 않다' });
    }
    const token = verifyToken(refreshToken, 'refresh');
    if (token) response.setHeader('x-account-id', token.sub);
    if (!token || revokedJtis.has(token.jti)) {
      return send(response, 401, { message: '리프레시 토큰이 유효하지 않다' });
    }

    // 늦추기 전에 무효로 만들어야, 새 토큰을 받기 전에 앱이 꺼지는 문제가 재현된다
    if (options.rotate) revokedJtis.add(token.jti);
    await sleep(options.refreshDelayMs);
    send(response, 200, createSession(token.sub));
  };

  const handleMe = (request: IncomingMessage, response: ServerResponse) => {
    const [scheme, accessToken = ''] = (request.headers.authorization ?? '').split(' ');
    const token = scheme === 'Bearer' ? verifyToken(accessToken, 'access') : undefined;
    const account = ACCOUNTS.find((item) => item.profile.accountId === token?.sub);
    if (!account) return send(response, 401, { message: '액세스 토큰이 유효하지 않다' });

    response.setHeader('x-account-id', account.profile.accountId);
    send(response, 200, account.profile);
  };

  const route = async (request: IncomingMessage, response: ServerResponse) => {
    switch (`${request.method} ${request.url}`) {
      case 'POST /login':
        return handleLogin(request, response);
      case 'POST /refresh':
        return handleRefresh(request, response);
      case 'GET /me':
        return handleMe(request, response);
      default:
        return send(response, 404, { message: '없는 경로다' });
    }
  };

  const handle = async (request: IncomingMessage, response: ServerResponse) => {
    try {
      await route(request, response);
    } catch (error) {
      // message에는 토큰이 섞일 수 있어 이름만 쓴다
      console.error(
        `요청을 처리하지 못했다 (${error instanceof Error ? error.name : typeof error})`,
      );
      if (response.headersSent) response.destroy();
      else send(response, 500, { message: '서버에서 요청을 처리하지 못했다' });
    }
  };

  const server = createServer((request, response) => void handle(request, response));

  server.listen(options.port, '127.0.0.1');
  await once(server, 'listening');

  return {
    port: (server.address() as AddressInfo).port,
    close: async () => {
      const closed = once(server, 'close');
      server.close();
      server.closeAllConnections();
      await closed;
    },
  };
};
