import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { WebSocket } from 'ws';
import { z } from 'zod';

// Node로 바로 실행하므로 확장자 없는 protocol은 타입만 가져온다
import type { AppCommand, AppMessage, Login } from '../src/protocol';

const dataSchema = z.object({
  accountId: z.string(),
  expiresAt: z.number().nullable(),
  token: z.string(),
});

export const startFakeApp = async (options: {
  port: number;
  id: string;
  name: string;
  platform: 'ios' | 'android';
  login: Login | null;
  ignoreApply?: boolean;
}) => {
  const { port, id, name, platform, ignoreApply = false } = options;
  let { login } = options;
  let socket: WebSocket;

  const send = (message: AppMessage) => socket.send(JSON.stringify(message));

  // 부를 때마다 앱이 새로 켜진 것이다
  const boot = async () => {
    socket = new WebSocket(`ws://127.0.0.1:${port}/app`);
    socket.on('message', (text: Buffer) => {
      const command = JSON.parse(text.toString()) as AppCommand;
      if (command.type === 'apply') restart(command);
    });
    await once(socket, 'open');
    send({
      type: 'hello',
      app: 'cafe',
      env: 'development',
      bootId: randomUUID(),
      platform,
      device: { id, name },
      login,
    });
  };

  const restart = ({ data }: Extract<AppCommand, { type: 'apply' }>) => {
    if (!ignoreApply) {
      const account = data === null ? null : dataSchema.parse(data);
      login = account && {
        accountId: account.accountId,
        expiresAt: account.expiresAt,
        data: account,
      };
    }
    socket.close();
    booted = boot();
  };

  let booted = boot();
  await booted;

  return {
    setLogin: (next: Login | null) => {
      login = next;
      // 다시 연결하는 중이면 곧 보낼 hello에 실린다
      if (socket.readyState === WebSocket.OPEN) send({ type: 'login', login });
    },
    stop: async () => {
      await booted;
      if (socket.readyState === WebSocket.CLOSED) return;
      socket.close();
      await once(socket, 'close');
    },
  };
};
