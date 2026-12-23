import { vi } from 'vitest';

import type { Session } from '../src/session';

type Listener = (key: string) => void;

const values = new Map<string, string>();
const listeners = new Set<Listener>();
const notify = (key: string) => listeners.forEach((listener) => listener(key));

export const mmkv = {
  set: (key: string, value: string) => {
    values.set(key, value);
    notify(key);
  },
  getString: (key: string) => values.get(key),
  remove: (key: string) => {
    const isRemoved = values.delete(key);
    notify(key);
    return isRemoved;
  },
  addOnValueChangedListener: (listener: Listener) => {
    listeners.add(listener);
    return { remove: () => void listeners.delete(listener) };
  },
};

export const resetMmkv = () => {
  values.clear();
  listeners.clear();
};

export const sessionOf = (name: string): Session => ({
  accountId: `user-${name}`,
  accessToken: `access-${name}`,
  refreshToken: `refresh-${name}`,
  refreshExpiresAt: 1_800_000_000_000,
});

export const fetchMock = vi.fn<(url: string, init: RequestInit) => Promise<Response>>();

export const reply = (status: number, body: unknown = { message: '실패' }) =>
  Response.json(body, { status });
