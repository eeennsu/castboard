import js from '@eslint/js';
import prettier from 'eslint-config-prettier';
import reactHooks from 'eslint-plugin-react-hooks';
import { defineConfig } from 'eslint/config';
import globals from 'globals';
import tseslint from 'typescript-eslint';

const GENERATED = [
  '**/dist/**',
  '**/build/**',
  '**/.next/**',
  '**/.expo/**',
  'coverage/**',
  'storybook-static/**',
  'out/**',
  'web-build/**',
  'packages/castboard/web-dist/**',
  'examples/cafe/{ios,android}/**',
];

// no-restricted-syntax는 override에서 옵션을 주면 배열이 통째로 바뀐다. 그래서 selector를 묶음별로 두고
// override마다 풀 묶음만 뺀 배열로 다시 건다(restrict). 한 파일에 override가 둘 겹치면 마지막 것만 이긴다.
const SYNTAX = {
  functionExpression: [
    {
      selector: 'VariableDeclarator > FunctionExpression',
      message: '함수 선언 금지: `const f = function`이 아니라 화살표 함수를 쓴다.',
    },
    {
      selector: 'ExportDefaultDeclaration > FunctionDeclaration',
      message: '함수 선언 금지: `export default function`이 아니라 화살표 함수를 쓴다.',
    },
  ],
  defaultExport: [
    {
      selector: 'ExportDefaultDeclaration',
      message:
        'default export 금지: named export를 쓴다. *.config.*, *.d.ts, *.stories.*만 예외다.',
    },
    {
      selector: "ExportSpecifier[exported.name='default']",
      message:
        'default export 금지: named export를 쓴다. *.config.*, *.d.ts, *.stories.*만 예외다.',
    },
  ],
  enum: [
    {
      selector: 'TSEnumDeclaration',
      message: 'enum 금지: `as const` 객체에서 유니온을 뽑는다.',
    },
  ],
  asUnknownAs: [
    {
      // `as never as`도 같은 우회다. `as any as`는 no-explicit-any가 잡는다.
      selector:
        "TSAsExpression[expression.type='TSAsExpression'][expression.typeAnnotation.type=/^TS(Unknown|Never)Keyword$/]",
      message: '`as unknown as`·`as never as` 금지: 타입을 맞추거나 경계에서 zod로 파싱한다.',
    },
  ],
  env: [
    {
      selector: "MemberExpression[object.name='process'][property.name='env']",
      message: 'process.env 직접 접근 금지: examples/cafe/src/config.ts에서만 읽는다.',
    },
    {
      selector: "MemberExpression[object.name='process'][computed=true][property.value='env']",
      message: "process['env'] 직접 접근 금지: examples/cafe/src/config.ts에서만 읽는다.",
    },
    {
      selector:
        "VariableDeclarator[init.name='process'] > ObjectPattern > Property[key.name='env']",
      message: 'process에서 env 구조 분해 금지: examples/cafe/src/config.ts에서만 읽는다.',
    },
    {
      selector: "MemberExpression[object.type='MetaProperty'][property.name='env']",
      message: 'import.meta.env 직접 접근 금지: examples/cafe/src/config.ts에서만 읽는다.',
    },
  ],
};

const restrict = (...lifted) => [
  'error',
  ...Object.entries(SYNTAX)
    .filter(([group]) => !lifted.includes(group))
    .flatMap(([, selectors]) => selectors),
];

// 설정 파일 안에 두는 인라인 규칙: `TODO(태그):` 형식이 아닌 것을 잡는다.
// no-warning-comments는 `TODO(verify):`까지 잡아서 쓰지 못한다.
const local = {
  rules: {
    'todo-format': {
      meta: { type: 'problem', schema: [] },
      create: (context) => ({
        Program: () => {
          for (const comment of context.sourceCode.getAllComments()) {
            // `TODO.md` 같은 파일 이름은 표식이 아니다
            if (/\bTODO\b(?!\.\w|\([^)\s]+\):)/.test(comment.value)) {
              context.report({ loc: comment.loc, message: 'TODO는 `TODO(태그):` 형식으로 쓴다.' });
            }
          }
        },
      }),
    },
  },
};

export default defineConfig(
  { ignores: GENERATED },
  js.configs.recommended,
  tseslint.configs.recommendedTypeChecked,
  reactHooks.configs.flat.recommended,
  {
    languageOptions: {
      parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname },
    },
    plugins: { local },
    rules: {
      'func-style': ['error', 'expression'],
      'prefer-arrow-callback': 'error',
      'no-restricted-syntax': restrict(),
      '@typescript-eslint/consistent-type-definitions': ['error', 'type'],
      '@typescript-eslint/no-explicit-any': 'error',
      '@typescript-eslint/no-non-null-assertion': 'error',
      '@typescript-eslint/no-floating-promises': 'error',
      '@typescript-eslint/await-thenable': 'error',
      '@typescript-eslint/no-unused-vars': [
        'warn',
        {
          argsIgnorePattern: '^_',
          varsIgnorePattern: '^_',
          caughtErrorsIgnorePattern: '^_',
          destructuredArrayIgnorePattern: '^_',
        },
      ],
      'no-console': ['warn', { allow: ['warn', 'error'] }],
      'local/todo-format': 'error',
    },
  },
  // override: 파일 범위별로 푸는 것
  { files: ['**/*.stories.*'], rules: { 'no-restricted-syntax': restrict('defaultExport') } },
  {
    files: ['**/*.d.ts'],
    rules: {
      'no-restricted-syntax': restrict('defaultExport'),
      '@typescript-eslint/consistent-type-definitions': 'off',
    },
  },
  { files: ['examples/cafe/src/config.ts'], rules: { 'no-restricted-syntax': restrict('env') } },
  // 설정 파일은 default export가 필요하다. env를 읽는 곳은 위의 config.ts 하나다
  { files: ['**/*.config.*'], rules: { 'no-restricted-syntax': restrict('defaultExport') } },
  // 사용자에게 상태를 알리는 진입점이다
  {
    files: ['packages/castboard/src/{client,cli}.ts', 'examples/cafe-server/src/main.ts'],
    rules: { 'no-console': ['warn', { allow: ['warn', 'error', 'info'] }] },
  },
  // 설정·스크립트 파일은 tsconfig에 없어서 projectService가 파싱 에러를 낸다
  {
    files: ['**/*.{js,cjs,mjs}'],
    extends: [tseslint.configs.disableTypeChecked],
    languageOptions: { globals: globals.node },
  },
  // .jsx는 기본 files(js·cjs·mjs)에도 typescript-eslint(ts 계열)에도 없어 아무 설정 없이 무시된다.
  // allowJs가 없으면 tsconfig에도 없으므로 타입 검사는 끈다.
  { files: ['**/*.jsx'], extends: [tseslint.configs.disableTypeChecked] },
  // metro.config.js 같은 CommonJS 설정은 require()로 프리셋을 읽는다
  { files: ['**/*.{js,cjs}'], rules: { '@typescript-eslint/no-require-imports': 'off' } },
  // import로는 릴리스 번들에서 castboard를 뺄 수 없다
  { files: ['examples/cafe/index.ts'], rules: { '@typescript-eslint/no-require-imports': 'off' } },
  prettier,
);
