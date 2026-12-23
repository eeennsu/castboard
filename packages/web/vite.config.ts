import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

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
      },
    },
  },
  test: { environment: 'jsdom', include: ['test/**/*.test.{ts,tsx}'] },
});
