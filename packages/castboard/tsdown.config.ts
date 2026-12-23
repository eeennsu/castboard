import { defineConfig } from 'tsdown';

export default defineConfig([
  {
    entry: ['src/client.ts', 'src/protocol.ts'],
    platform: 'neutral',
    dts: true,
    clean: true,
    // Metro 기본 확장자 목록에 mjs가 없어 .js로 낸다
    fixedExtension: false,
    // zod의 export * as 구문을 RN CLI의 기본 Babel 프리셋이 변환하지 못한다
    deps: { alwaysBundle: ['zod'], onlyBundle: ['zod'], dts: { neverBundle: ['zod'] } },
  },
  {
    entry: ['src/cli.ts'],
    platform: 'node',
    dts: false,
    // 기본값(켜짐)이면 위 설정이 낸 파일을 지운다
    clean: false,
    fixedExtension: false,
  },
]);
