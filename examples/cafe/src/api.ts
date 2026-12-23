import type { z } from 'zod';

import { config } from './config';

const TIMEOUT_MS = 15_000;

export class ApiError extends Error {
  constructor(readonly status: number) {
    super(`HTTP ${status}`);
    this.name = 'ApiError';
  }
}

export const isUnauthorized = (error: unknown) => error instanceof ApiError && error.status === 401;

export const requestJson = async <T>(
  path: string,
  schema: z.ZodType<T>,
  init: RequestInit,
): Promise<T> => {
  // 안드로이드의 fetch는 시간 제한이 없어, 답이 없으면 재발급을 기다리는 castboard의 read도 끝나지 않는다
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const response = await fetch(`${config.apiUrl}${path}`, { ...init, signal: controller.signal });
    if (!response.ok) throw new ApiError(response.status);
    return schema.parse(await response.json());
  } finally {
    clearTimeout(timer);
  }
};
