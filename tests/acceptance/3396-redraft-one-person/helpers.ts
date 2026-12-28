import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

export const REPO = fileURLToPath(new URL('../../../', import.meta.url));
export const EVIDENCE_SUITE = 'tests/acceptance/62/evidence.test.ts';
export const QUOTE_TEST = "AC10 a change whose quote isn't at its handle is refused, naming the handle";

export interface Assertion { fullName: string; status: string; failureMessages?: string[] }

export async function suiteRunningQuoteTest(): Promise<string> {
  const lists = (await import(join(REPO, 'scripts/lanes-lists.mjs'))) as { redrafted: Record<string, string> };
  const folder = lists.redrafted[EVIDENCE_SUITE];
  const file = folder ? join(folder, 'evidence.test.ts') : EVIDENCE_SUITE;
  if (!existsSync(join(REPO, file))) throw new Error(`BLOCKED: #62's evidence suite is not at ${file}`);
  return file;
}

function git(...args: string[]): { status: number | null; stdout: string } {
  const r = spawnSync('/usr/bin/git', args, { cwd: REPO, encoding: 'utf8', maxBuffer: 1 << 26 });
  return { status: r.status, stdout: r.stdout ?? '' };
}

export function changeSinceMergeBase(file: string): string {
  const base = git('merge-base', 'HEAD', 'origin/main');
  if (base.status !== 0) throw new Error('BLOCKED: no merge base with origin/main');
  return git('diff', base.stdout.trim(), '--', file).stdout;
}

export function runQuoteTest(file: string): Assertion[] {
  const dir = mkdtempSync(join(tmpdir(), 'deep-3396-one-'));
  try {
    const out = join(dir, 'report.json');
    const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith('VITEST')));
    const result = spawnSync(process.execPath, [join(REPO, 'node_modules/vitest/vitest.mjs'), 'run', '--reporter=json', `--outputFile.json=${out}`, '-t', 'AC10', file],
      { cwd: REPO, env, encoding: 'utf8', timeout: 600_000, killSignal: 'SIGKILL', maxBuffer: 1 << 28 });
    if (!existsSync(out)) throw new Error(`BLOCKED: vitest wrote no report for ${file} (status ${result.status}, signal ${result.signal}): ${(result.stderr ?? '').slice(-2000)}`);
    const report = JSON.parse(readFileSync(out, 'utf8')) as { testResults: { name: string; assertionResults: Assertion[] }[] };
    return report.testResults.filter((r) => r.name.endsWith(file)).flatMap((r) => r.assertionResults);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

export function filesHolding(root: string, text: string): string[] {
  const found: string[] = [];
  const walk = (dir: string): void => {
    for (const name of readdirSync(dir)) {
      const path = join(dir, name);
      if (statSync(path).isDirectory()) walk(path);
      else if (readFileSync(path).includes(Buffer.from(text, 'utf8'))) found.push(relative(root, path));
    }
  };
  walk(root);
  return found;
}
