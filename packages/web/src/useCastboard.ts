import {
  cardNameSchema,
  parseMessage,
  WEB_PATH,
  webMessageSchema,
  type WebCommand,
  type WebMessage,
  type WebRequest,
} from 'castboard/protocol';
import { useEffect, useRef, useState } from 'react';

import { copy } from './copy';

const RETRY_MS = 2_000;

export type StateMessage = Extract<WebMessage, { type: 'state' }>;
export type CommandResult = { ok: true } | { ok: false; reason: string };
export type Run = (command: WebCommand) => Promise<CommandResult>;

const reject = (reason: string): CommandResult => ({ ok: false, reason });

export const useCastboard = (): { state: StateMessage | null; online: boolean; run: Run } => {
  const [state, setState] = useState<StateMessage | null>(null);
  const [online, setOnline] = useState(false);
  const request = useRef<Run>(null);

  useEffect(() => {
    let retryTimer: ReturnType<typeof setTimeout> | undefined;
    let isStopped = false;
    let socket: WebSocket;

    const connect = () => {
      const current = new WebSocket(`ws://${location.host}${WEB_PATH}`);
      const waiting = new Map<number, (result: CommandResult) => void>();
      let lastId = 0;
      socket = current;

      request.current = (command) =>
        new Promise((resolve) => {
          if (current.readyState !== WebSocket.OPEN) return resolve(reject(copy.disconnected));
          lastId += 1;
          waiting.set(lastId, resolve);
          current.send(JSON.stringify({ id: lastId, command } satisfies WebRequest));
        });

      current.addEventListener('message', ({ data }) => {
        const message = parseMessage(webMessageSchema, String(data));
        if (!message.ok) return console.error(`castboard: ${message.reason}`);
        const { value } = message;
        if (value.type === 'state') {
          setState(value);
          // 끊기기 전의 칸을 누르지 못하게 새 state가 온 뒤에 켠다
          setOnline(true);
          return;
        }
        waiting.get(value.id)?.(value.ok ? { ok: true } : reject(value.reason));
        waiting.delete(value.id);
      });

      current.addEventListener('close', () => {
        for (const resolve of waiting.values()) resolve(reject(copy.disconnected));
        waiting.clear();
        if (isStopped) return;
        setOnline(false);
        retryTimer = setTimeout(connect, RETRY_MS);
      });
    };

    connect();
    return () => {
      isStopped = true;
      clearTimeout(retryTimer);
      socket.close();
    };
  }, []);

  const run: Run = async (command) => {
    // 서버의 거절 이유는 zod의 영어 문장이라 먼저 막는다
    if ('name' in command && !cardNameSchema.safeParse(command.name).success) {
      return reject(copy.invalidName);
    }
    return request.current?.(command) ?? reject(copy.disconnected);
  };

  return { state, online, run };
};

// 명령을 보내고 거절된 이유를 부른 자리에 보인다. 다시 연결되거나 situation이 바뀌면 지난 이유를 지운다
export const useCommand = (run: Run, online: boolean, situation = '') => {
  const [reason, setReason] = useState<string | null>(null);
  const [seen, setSeen] = useState({ online, situation });
  if (seen.online !== online || seen.situation !== situation) {
    setSeen({ online, situation });
    // 끊길 때는 그 때문에 거절된 이유를 남겨 둔다
    if (online || seen.situation !== situation) setReason(null);
  }

  const send = async (command: WebCommand): Promise<boolean> => {
    setReason(null);
    const result = await run(command);
    if (!result.ok) setReason(result.reason);
    return result.ok;
  };

  return { reason, send, clear: () => setReason(null) };
};
