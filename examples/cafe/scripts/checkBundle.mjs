// castboard 연결 코드가 개발 번들에만 실리는지 본다
import { execSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const MARK = 'connectCastboard';

const hasMark = (flags) => {
  const output = mkdtempSync(join(tmpdir(), 'cafe-bundle-'));
  try {
    // execSync는 셸로 돌아 윈도우의 pnpm.cmd도 찾는다
    execSync(
      `pnpm exec expo export --platform ios --no-bytecode --no-minify ${flags} --output-dir "${output}"`,
      { cwd: join(import.meta.dirname, '..'), stdio: 'inherit' },
    );
    const bundles = readdirSync(output, { recursive: true }).filter((file) => file.endsWith('.js'));
    if (bundles.length === 0) throw new Error('JS 번들이 나오지 않았다');
    return bundles.some((file) => readFileSync(join(output, file), 'utf8').includes(MARK));
  } finally {
    rmSync(output, { recursive: true, force: true });
  }
};

const inRelease = hasMark('');
const inDevelopment = hasMark('--dev');
console.warn(
  `${MARK}: 릴리스 ${inRelease ? '있음' : '없음'}, 개발 ${inDevelopment ? '있음' : '없음'}`,
);
if (inRelease || !inDevelopment) process.exitCode = 1;
