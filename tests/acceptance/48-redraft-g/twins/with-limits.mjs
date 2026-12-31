import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../../../..');
export const harness = join(repoRoot, 'scripts/agent-harness.mjs');

export function runHarnessWithLimits(change) {
  const args = process.argv.slice(2);
  if (args[0] === 'budgets') {
    const at = args.indexOf('--budgets');
    const source = at < 0 ? join(repoRoot, 'benchmarks/budgets.json') : args[at + 1];
    const budgets = JSON.parse(readFileSync(source, 'utf8'));
    budgets.harness = { ...budgets.harness, limits: change(budgets.harness.limits) };
    const file = join(mkdtempSync(join(tmpdir(), 'h48g-twin-')), 'budgets.json');
    writeFileSync(file, JSON.stringify(budgets));
    if (at < 0) args.push('--budgets', file);
    else args[at + 1] = file;
  }
  const result = spawnSync(process.execPath, [harness, ...args], { stdio: 'inherit' });
  process.exit(result.status ?? 1);
}
