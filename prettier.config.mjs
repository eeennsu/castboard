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
  plugins: ['@ianvs/prettier-plugin-sort-imports'],
  // 외부 패키지(Node 내장 포함) → 상대경로
  importOrder: ['<BUILTIN_MODULES>', '<THIRD_PARTY_MODULES>', '', '^[./]'],
  importOrderTypeScriptVersion: '5.0.0',
};
