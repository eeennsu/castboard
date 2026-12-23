import {
  webRequestSchema,
  type CardView,
  type DeviceView,
  type WebMessage,
  type WebRequest,
} from 'castboard/protocol';

import type { StateMessage } from '../src/useCastboard';

export class FakeSocket extends EventTarget {
  static readonly OPEN = 1;
  static all: FakeSocket[] = [];

  readyState = 0;
  sent: WebRequest[] = [];

  constructor(readonly url: string) {
    super();
    FakeSocket.all.push(this);
  }

  send(text: string) {
    this.sent.push(webRequestSchema.parse(JSON.parse(text)));
  }

  close() {
    this.readyState = 3;
    this.dispatchEvent(new Event('close'));
  }

  receive(message: WebMessage) {
    this.readyState = FakeSocket.OPEN;
    this.dispatchEvent(new MessageEvent('message', { data: JSON.stringify(message) }));
  }
}

export const lastSocket = (): FakeSocket => {
  const socket = FakeSocket.all.at(-1);
  if (!socket) throw new Error('연 소켓이 없다');
  return socket;
};

const PLACE = { app: 'cafe', env: 'development' };
const DAY_MS = 86_400_000;

export const card = (id: string, overrides: Partial<CardView> = {}): CardView => ({
  id,
  name: `카드 ${id}`,
  accountId: `account-${id}`,
  expiresAt: Date.now() + 13.5 * DAY_MS,
  savedAt: 0,
  ...overrides,
});

export const device = (key: string, overrides: Partial<DeviceView> = {}): DeviceView => ({
  ...PLACE,
  key,
  name: `기기 ${key}`,
  platform: 'ios',
  connected: true,
  login: null,
  status: { kind: 'idle' },
  ...overrides,
});

export const stateOf = (devices: DeviceView[], cards: CardView[]): StateMessage => ({
  type: 'state',
  devices,
  drawers: [{ ...PLACE, cards }],
});
