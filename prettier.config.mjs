/** @type {import('prettier').Config} */
export default {
  semi: true,
  singleQuote: true,
  jsxSingleQuote: true,
  tabWidth: 2,
  printWidth: 100,
  trailingComma: 'all',
  arrowParens: 'always',
  quoteProps: 'consistent',
  // tailwind 플러그인은 맨 끝이 아니면 클래스를 정렬하지 않는다
  plugins: ['@ianvs/prettier-plugin-sort-imports', 'prettier-plugin-tailwindcss'],
  tailwindStylesheet: './packages/web/src/index.css',
  // 외부 패키지(Node 내장 포함) → 상대경로
  importOrder: ['<BUILTIN_MODULES>', '<THIRD_PARTY_MODULES>', '', '^[./]'],
  importOrderTypeScriptVersion: '5.0.0',
};
