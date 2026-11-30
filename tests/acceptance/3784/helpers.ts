import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const REPO = realpathSync(fileURLToPath(new URL('../../../', import.meta.url)));
export const ID = '#3784.e552c2d4';
export const WRITTEN = '222153ffb';
export const SPINE = 'docs/spine.json';
export const AC2 = '#567.934c6451';
export const AC3 = '#567.317a15a0';

export interface Landing { issue: number; merge: string }
export interface Task { issue: number; landed: Landing[] }
export interface SpineRecord { tasks: Task[]; started?: unknown; landed?: unknown; days?: unknown }

export function git(...args: string[]): { ok: boolean; out: string; err: string } {
  const r = spawnSync('/usr/bin/git', args, { cwd: REPO, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
  if (r.error) throw Error(`BLOCKED: ${ID} git can't run here: ${r.error.message}`);
  return { ok: r.status === 0, out: r.stdout.trim(), err: r.stderr.trim() };
}

export function historyOrBlocked(): void {
  const shallow = git('rev-parse', '--is-shallow-repository');
  if (!shallow.ok) throw Error(`BLOCKED: ${ID} this checkout has no git history: ${shallow.err}`);
  if (shallow.out === 'true') throw Error(`BLOCKED: ${ID} this checkout is shallow; main's first-parent line and the record's history can't be read`);
}

export function commitOrBlocked(rev: string, why: string): string {
  const r = git('rev-parse', '--verify', '--quiet', `${rev}^{commit}`);
  if (!r.ok) throw Error(`BLOCKED: ${ID} ${rev} (${why}) is no commit in this clone; fetch the refs that hold it`);
  return r.out;
}

const parse = (text: string, where: string): SpineRecord => {
  try {
    return JSON.parse(text) as SpineRecord;
  } catch (error) {
    throw Error(`BLOCKED: ${ID} ${where} isn't JSON: ${(error as Error).message}`);
  }
};

export function current(): SpineRecord {
  const file = join(REPO, SPINE);
  if (!existsSync(file)) throw Error(`BLOCKED: ${ID} ${SPINE} doesn't exist in this checkout`);
  return parse(readFileSync(file, 'utf8'), SPINE);
}

export function written(): SpineRecord {
  historyOrBlocked();
  commitOrBlocked(WRITTEN, `the commit that wrote ${SPINE}`);
  const r = git('show', `${WRITTEN}:${SPINE}`);
  if (!r.ok) throw Error(`BLOCKED: ${ID} ${SPINE} as ${WRITTEN} wrote it can't be read: ${r.err}`);
  return parse(r.out, `${SPINE} at ${WRITTEN}`);
}

export const landings = (rec: SpineRecord): { task: number; issue: number; merge: string }[] =>
  (Array.isArray(rec.tasks) ? rec.tasks : []).flatMap((t) => (Array.isArray(t.landed) ? t.landed : []).map((l) => ({ task: t.issue, issue: l.issue, merge: String(l.merge) })));

export function firstParentLine(): Set<string> {
  historyOrBlocked();
  const r = git('rev-list', '--first-parent', 'HEAD');
  if (!r.ok) throw Error(`BLOCKED: ${ID} HEAD's first-parent line can't be read: ${r.err}`);
  return new Set(r.out.split('\n'));
}

export const stamp = (sha: string): string | undefined => {
  const r = git('log', '-1', '--format=tree %T, author time %at, commit time %ct', sha);
  return r.ok ? r.out : undefined;
};

export interface Ran567 { tests: { name: string; status: string; why: string }[]; shown: string }

export function run567(): Ran567 {
  const vitest = join(REPO, 'node_modules/vitest/vitest.mjs');
  if (!existsSync(vitest)) throw Error(`BLOCKED: ${ID} vitest isn't installed in this checkout (npm ci)`);
  if (!existsSync(join(REPO, 'tests/acceptance/567/fast.test.ts'))) throw Error(`BLOCKED: ${ID} tests/acceptance/567/fast.test.ts doesn't exist in this checkout`);
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'dh3784-')));
  try {
    const out = join(dir, 'report.json');
    const env: NodeJS.ProcessEnv = {};
    for (const [key, value] of Object.entries(process.env)) if (!/^(VITEST|TEST$|NODE_ENV$|NODE_OPTIONS$)/.test(key)) env[key] = value;
    env.NO_COLOR = '1';
    const r = spawnSync(process.execPath, [vitest, 'run', '--root', 'tests/acceptance/567', '--no-file-parallelism', '-t', `${AC2.replace('.', '\\.')}|${AC3.replace('.', '\\.')}`, '--reporter=json', `--outputFile=${out}`, 'fast.test.ts'], { cwd: REPO, env, encoding: 'utf8', timeout: 600_000, maxBuffer: 64 * 1024 * 1024 });
    const shown = `exit ${r.status}${r.signal ? ` (${r.signal})` : ''}, stderr ${JSON.stringify((r.stderr ?? '').slice(-1500))}`.split(process.env.HOME || '\u0000').join('~');
    if (!existsSync(out)) throw Error(`BLOCKED: ${ID} #567's fast tests wrote no report: ${shown}`);
    const report = JSON.parse(readFileSync(out, 'utf8')) as { testResults: { message?: string; assertionResults: { fullName: string; status: string; failureMessages?: string[] }[] }[] };
    const tests = report.testResults.flatMap((f) => (f.assertionResults.length ? f.assertionResults : [{ fullName: `file: ${f.message ?? ''}`, status: 'failed', failureMessages: [] }]).map((t) => ({ name: t.fullName, status: t.status, why: (t.failureMessages ?? []).join('\n').split('\n')[0] ?? '' })));
    return { tests, shown };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
