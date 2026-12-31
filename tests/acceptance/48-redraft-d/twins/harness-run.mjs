import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const harness = resolve(dirname(fileURLToPath(import.meta.url)), '../../../../scripts/agent-harness.mjs');

export function withBudgetLimits(args, change) {
  const at = args.indexOf('--budgets');
  if (at < 0) return args;
  const budgets = JSON.parse(readFileSync(args[at + 1], 'utf8'));
  budgets.harness = { ...budgets.harness, limits: change(budgets.harness.limits) };
  const file = join(mkdtempSync(join(tmpdir(), 'h48d-twin-')), 'budgets.json');
  writeFileSync(file, JSON.stringify(budgets));
  return [...args.slice(0, at + 1), file, ...args.slice(at + 2)];
}

export function runHarness(args, rewriteLine = (line) => line) {
  const run = spawnSync(process.execPath, [harness, ...args], { encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, stdio: ['inherit', 'pipe', 'inherit'] });
  const lines = (run.stdout ?? '').split('\n').map(rewriteLine);
  process.stdout.write(lines.join('\n'));
  return run.status ?? 1;
}

export function rewriteLane(change) {
  return (line) => {
    try {
      const value = JSON.parse(line);
      return value?.lane === 'harness budgets' ? JSON.stringify(change(value)) : line;
    } catch {
      return line;
    }
  };
}
