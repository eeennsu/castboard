import type { IncomingMessage } from 'node:http';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

const LOCAL_HOSTS = ['localhost', '127.0.0.1'];

const isOwnPage = ({ headers: { origin, host } }: IncomingMessage) => {
  if (!origin || !host || !URL.canParse(origin)) return false;
  const page = new URL(origin);
  return page.host === host && LOCAL_HOSTS.includes(page.hostname);
};

export default defineConfig({
  plugins: [react(), tailwindcss()],
  build: { outDir: '../castboard/web-dist', emptyOutDir: true },
  server: {
    proxy: {
      // 서버는 자기 주소의 Origin과 Host만 받는다. Vite가 target을 그대로 Origin에 넣어 ws://로 적으면 거절된다
      '/web': {
        target: 'http://127.0.0.1:4747',
        ws: true,
        changeOrigin: true,
        rewriteWsOrigin: true,
        // Origin을 바꿔 보내면 서버의 검사가 소용없어진다. 다른 사이트의 연결은 여기서 끊는다
        bypass: (request) => (isOwnPage(request) ? undefined : false),
      },
    },
  },
  test: { environment: 'jsdom', include: ['test/**/*.test.{ts,tsx}'] },
});
