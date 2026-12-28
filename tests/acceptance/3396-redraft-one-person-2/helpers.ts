import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect } from 'vitest';

export const REPO = fileURLToPath(new URL('../../../', import.meta.url));
export const ORIGINAL_62_EVIDENCE = 'tests/acceptance/62/evidence.test.ts';
export const QUOTE_REFUSAL_TITLE = "AC10 a change whose quote isn't at its handle is refused, naming the handle";
export const QUOTE_REFUSAL_BLOCK_AT_BASE = '34d58fc0802ffcdb07082f32cf808229a2ec18e4ab0f55a301fb83bc036b75ba';

export const sha256 = (text: string): string => createHash('sha256').update(text).digest('hex');

export async function currentFileOf(original: string): Promise<string> {
  const lanes = (await import('../../../scripts/lanes-lists.mjs')) as { redrafted: Record<string, string> };
  let path = original;
  const seen = new Set<string>();
  for (;;) {
    const to = lanes.redrafted[path];
    if (to === undefined) return path;
    expect(seen.has(path), `the lanes' redrafts of ${original} end: ${[...seen].join(' -> ')}`).toBe(false);
    seen.add(path);
    const name = path.split('/').pop()!;
    path = to.endsWith('/') ? `${to}${name}` : to;
  }
}

export function describeBlock(source: string, title: string): string {
  const quoted = [`describe("${title}"`, `describe('${title}'`, `describe(\`${title}\``];
  const start = Math.max(...quoted.map((q) => source.indexOf(q)));
  expect(start, `the file holds describe(${JSON.stringify(title)})`).toBeGreaterThanOrEqual(0);
  const next = source.indexOf('\ndescribe(', start + 1);
  return source.slice(start, next < 0 ? source.length : next).trim();
}

export interface Ran { name: string; status: string; message: string }

export function runVitestFile(file: string, namePattern: string): { tests: Ran[]; exit: number | null; tail: string } {
  const dir = mkdtempSync(join(tmpdir(), 'deep-3396-one-person-'));
  try {
    const report = join(dir, 'report.json');
    const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('VITEST') && k !== 'DEEP_PROOF_VITEST_REPORT')) as NodeJS.ProcessEnv;
    const run = spawnSync(process.execPath, [join(REPO, 'node_modules', 'vitest', 'vitest.mjs'), 'run', `--testNamePattern=${namePattern}`, '--reporter=json', `--outputFile.json=${report}`, file], {
      cwd: REPO, env, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, timeout: 900_000, killSignal: 'SIGKILL',
    });
    const tail = `${(run.stdout ?? '').slice(-1500)}\n${(run.stderr ?? '').slice(-1500)}`;
    expect(run.error === undefined, `vitest on ${file} finished within 15 minutes: ${run.error?.message ?? ''}`).toBe(true);
    expect(existsSync(report), `vitest on ${file} wrote its JSON report (exit ${run.status}):\n${tail}`).toBe(true);
    const json = JSON.parse(readFileSync(report, 'utf8')) as { testResults?: { name: string; assertionResults?: { ancestorTitles: string[]; title: string; status: string; failureMessages?: string[] }[] }[] };
    const tests: Ran[] = [];
    for (const f of json.testResults ?? []) {
      expect(relative(realpathSync(REPO), realpathSync(f.name)), 'vitest ran the file asked for').toBe(file);
      for (const t of f.assertionResults ?? []) tests.push({ name: [...t.ancestorTitles, t.title].join(' › '), status: t.status, message: (t.failureMessages?.[0] ?? '').split('\n').filter(Boolean).slice(0, 4).join(' / ') });
    }
    return { tests, exit: run.status, tail };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
