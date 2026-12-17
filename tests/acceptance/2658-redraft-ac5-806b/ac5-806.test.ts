import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'vitest';

const REPO = fileURLToPath(new URL('../../../', import.meta.url));
const SUITE = 'tests/acceptance/806/';
const BY_HAND_ON_THE_MERGE_BASE = ['tests/acceptance/806/live.test.ts', 'tests/acceptance/806/unbound.test.ts'];
const RUN_LIMIT_MS = 55 * 60_000;
const STATES = ['FAIL', 'INVALID', 'BLOCKED', 'INCONCLUSIVE'] as const;
type State = (typeof STATES)[number];

interface Report { testResults?: { name: string; status: string; message?: string; assertionResults?: { fullName: string; status: string; failureMessages?: string[] }[] }[] }

const gitEnv = Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith('GIT_')));
const firstLine = (text = ''): string => text.split('\n').find((line) => line.trim()) ?? '';

function git(args: string[], input?: string): string {
  const run = spawnSync('git', args, { cwd: REPO, env: gitEnv, encoding: 'utf8', input, maxBuffer: 1 << 28, timeout: 120_000 });
  if (run.error || run.status !== 0) throw Error(`BLOCKED: git ${args.join(' ')} failed: ${firstLine(run.stderr || run.error?.message)}`);
  return run.stdout;
}

function filesAt(base: string): Map<string, string> {
  return new Map(git(['ls-tree', '-r', '-z', '--full-tree', base, '--', SUITE]).split('\0').filter(Boolean).map((row) => {
    const tab = row.indexOf('\t');
    return [row.slice(tab + 1), row.slice(0, tab).split(' ')[2] ?? ''];
  }));
}

function filesNow(): Map<string, string> {
  const paths = [...new Set(git(['ls-files', '-z', '--cached', '--others', '--exclude-standard', '--', SUITE]).split('\0').filter(Boolean))].filter((path) => existsSync(join(REPO, path)));
  const hashes = paths.length ? git(['hash-object', '--stdin-paths'], `${paths.join('\n')}\n`).trim().split('\n') : [];
  return new Map(paths.map((path, index) => [path, hashes[index] ?? '']));
}

function changesFrom(then: Map<string, string>, now: Map<string, string>): string[] {
  return [...new Set([...then.keys(), ...now.keys()])].sort().flatMap((path) => {
    if (!then.has(path)) return [`${path} is not in the merge base`];
    if (!now.has(path)) return [`${path} is gone`];
    return then.get(path) === now.get(path) ? [] : [`${path} differs from the merge base's`];
  });
}

const stateOf = (message: string): State => (message.match(/^(?:\w*Error: )?(BLOCKED|INCONCLUSIVE|INVALID)\b/)?.[1] as State | undefined) ?? 'FAIL';

function stopGroup(pid: number | undefined): void {
  if (!pid) return;
  try { process.kill(-pid, 'SIGKILL'); } catch (error) { if ((error as NodeJS.ErrnoException).code !== 'ESRCH') throw error; }
}

async function runAsTheLanesRun(files: string[]): Promise<{ outcomes: { id: string; state: State | 'PASS'; note: string }[]; ran: Set<string> }> {
  const vitest = join(REPO, 'node_modules', 'vitest', 'vitest.mjs');
  if (!existsSync(vitest)) throw Error(`BLOCKED: no Vitest at ${vitest}; run npm ci`);
  const dir = mkdtempSync(join(tmpdir(), 'deep-2658-ac5-806-'));
  const report = join(dir, 'report.json');
  const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !/^VITEST|^TEST$|^NODE_TEST_CONTEXT$/.test(key)));
  try {
    const child = spawn(process.execPath, [vitest, 'run', '--no-file-parallelism', '--reporter=json', `--outputFile=${report}`, ...files],
      { cwd: REPO, env, detached: true, stdio: ['ignore', 'ignore', 'pipe'] });
    let stderr = '';
    child.stderr.setEncoding('utf8').on('data', (chunk: string) => { stderr = (stderr + chunk).slice(-2000); });
    let late = false;
    const timer = setTimeout(() => { late = true; stopGroup(child.pid); }, RUN_LIMIT_MS);
    const status = await new Promise<number | null>((done, failed) => { child.on('error', failed); child.on('exit', done); })
      .catch((error: Error) => { throw Error(`BLOCKED: Vitest could not run ${SUITE}: ${error.message}`); })
      .finally(() => clearTimeout(timer));
    if (late) throw Error(`INCONCLUSIVE: ${SUITE}'s lane files did not finish within ${RUN_LIMIT_MS / 60_000} minutes; every process of the run was stopped`);
    if (!existsSync(report)) throw Error(`BLOCKED: Vitest wrote no report for ${SUITE} (exit ${String(status)}): ${stderr}`);
    const parsed = JSON.parse(readFileSync(report, 'utf8')) as Report;
    const outcomes: { id: string; state: State | 'PASS'; note: string }[] = [];
    const ran = new Set<string>();
    for (const file of parsed.testResults ?? []) {
      const path = relative(REPO, file.name);
      ran.add(path);
      const tests = file.assertionResults ?? [];
      if (file.status === 'failed' && !tests.some((t) => t.status === 'failed')) outcomes.push({ id: `${path} (file)`, state: stateOf(firstLine(file.message)), note: firstLine(file.message).slice(0, 600) });
      for (const t of tests) {
        const id = `${path} › ${t.fullName}`;
        const message = firstLine((t.failureMessages ?? []).join('\n'));
        if (t.status === 'passed') outcomes.push({ id, state: 'PASS', note: '' });
        else if (t.status === 'failed') outcomes.push({ id, state: stateOf(message), note: message.slice(0, 600) });
        else outcomes.push({ id, state: 'INCONCLUSIVE', note: `${t.status}, so it ran nothing on this machine` });
      }
    }
    return { outcomes, ran };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

test('AC5 #2658.cc340abe tests/acceptance/806/ passes unchanged: its files are the merge base\'s, and every test of the files the lanes run of it passes', async () => {
  const base = git(['merge-base', 'HEAD', 'origin/main']).trim();
  const then = filesAt(base);
  if (!then.size) throw Error(`BLOCKED: the merge base ${base.slice(0, 12)} holds no ${SUITE}`);
  const changed = changesFrom(then, filesNow());
  if (changed.length) throw Error(`FAIL: ${SUITE} is not unchanged from the merge base ${base.slice(0, 12)}: ${changed.join('; ')}`);
  const files = [...then.keys()].filter((path) => path.endsWith('.test.ts') && !BY_HAND_ON_THE_MERGE_BASE.includes(path)).sort();
  if (!files.length) throw Error(`BLOCKED: ${SUITE} holds no file the lanes run`);
  const { outcomes, ran } = await runAsTheLanesRun(files);
  for (const file of files) if (!ran.has(file)) outcomes.push({ id: file, state: 'BLOCKED', note: 'not in Vitest\'s report, so none of its tests ran' });
  for (const { id, state, note } of outcomes) console.log(`${state} ${id}${note ? `: ${note}` : ''}`);
  const passed = outcomes.filter((o) => o.state === 'PASS').length;
  console.log(`${SUITE} at ${base.slice(0, 12)}: ${passed} of ${outcomes.length} passed, in ${files.length} files: ${files.join(', ')}`);
  const worst = STATES.find((state) => outcomes.some((o) => o.state === state));
  if (worst) throw Error(`${worst}: ${SUITE} does not pass unchanged:\n  ${outcomes.filter((o) => o.state !== 'PASS').map((o) => `${o.state} ${o.id}: ${o.note}`).join('\n  ')}`);
  if (!passed) throw Error(`INCONCLUSIVE: no test of ${SUITE} ran`);
}, RUN_LIMIT_MS + 5 * 60_000);
