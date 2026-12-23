import { defineConfig } from 'tsdown';

export default defineConfig([
  {
    entry: ['src/protocol.ts'],
    platform: 'neutral',
    dts: true,
    clean: true,
    // Metro 기본 확장자 목록에 mjs가 없어 .js로 낸다
    fixedExtension: false,
  },
]);
