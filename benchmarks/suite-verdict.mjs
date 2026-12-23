import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const CHECKOUT = fileURLToPath(new URL('..', import.meta.url));

function verdictOf(code, output, passed) {
  if (code === 0 && /Tests\s+1 passed/.test(output)) return { status: 'PASS', reason: passed };
  const message = /\b(INCONCLUSIVE|BLOCKED|INVALID)\b[^\n]*/.exec(output)?.[0] ?? /AssertionError[^:]*: (.+)/.exec(output)?.[1] ?? `the test exited ${code}`;
  return { status: /^(INCONCLUSIVE|BLOCKED|INVALID)\b/.exec(message)?.[1] ?? 'FAIL', reason: message.trim() };
}

export function printVerdict({ criterion, suite, test, passed, logged }) {
  const { FORCE_COLOR, ...env } = process.env;
  const ran = spawnSync(process.execPath, ['node_modules/vitest/vitest.mjs', 'run', '--root', suite, test, '--testTimeout=600000', '--hookTimeout=180000'], {
    cwd: CHECKOUT, env: { ...env, NO_COLOR: '1' }, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024,
  });
  const output = `${ran.stdout}\n${ran.stderr}`;
  const reading = logged.exec(output)?.[0] ?? null;
  console.log(JSON.stringify({ criterion, reading, ...verdictOf(ran.status, output, passed) }));
}
