import { spawnSync, type SpawnSyncReturns } from 'node:child_process';
import { accessSync, constants } from 'node:fs';
import { cpus } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { expect, it } from 'vitest';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = join(HERE, '..', '..', '..');
const ID = '#3976.788f04e9';

interface Judged { status: string; reason?: string; runs?: number[]; margin?: number }
interface Measured {
  problems: string[];
  limit?: number;
  cores?: number;
  runs?: number[];
  readings?: Array<{ ratio: number; checked_ns: number; unchecked_ns: number; ms: number }>;
  loads?: Array<{ start: number; end: number }>;
  idle?: Array<number | null>;
  verdict?: Judged;
  fit?: Judged;
}

const show = (r: SpawnSyncReturns<string>): string =>
  `exit ${r.status}${r.signal ? ` (${r.signal})` : ''}${r.error ? ` (${r.error.message})` : ''}\nstdout:\n${(r.stdout ?? '').slice(-4000)}\nstderr:\n${(r.stderr ?? '').slice(-4000)}`;

function releaseLogic(): string {
  const env: NodeJS.ProcessEnv = { ...process.env, RUSTC_WRAPPER: '' };
  delete env['CARGO_TARGET_DIR'];
  const built = spawnSync('cargo', ['build', '--locked', '--release', '-p', 'deep-logic', '--bin', 'deep-logic'], {
    cwd: REPO,
    env,
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
    // deadline: a cold release build of deep-logic takes a few minutes on a reference Mac; twelve is a stuck build
    timeout: 12 * 60_000,
  });
  if (built.error || built.status !== 0) throw Error(`BLOCKED: the release deep-logic doesn't build: ${show(built)}`);
  const bin = join(REPO, 'target', 'release', 'deep-logic');
  accessSync(bin, constants.X_OK);
  return bin;
}

function measured(bin: string, pinned: number): { run: SpawnSyncReturns<string>; out: Measured | null } {
  const run = spawnSync(process.execPath, ['--import', pathToFileURL(join(HERE, 'pin-load.mjs')).href, join(HERE, 'measure.mjs'), REPO, bin], {
    cwd: REPO,
    env: { ...process.env, PIN_3976_LOAD: String(pinned) },
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
    // deadline: about thirty bakes of up to 360 steps, under a minute on a reference Mac; four minutes is a hung bake
    timeout: 4 * 60_000,
  });
  const last = (run.stdout ?? '').trim().split('\n').pop() ?? '';
  let out: Measured | null = null;
  try { out = JSON.parse(last) as Measured; } catch { out = null; }
  return { run, out };
}

it('#3976.788f04e9 on the 8,000-agent fixture, rewrite-checked valid stores take at most 1.15x the step time of the same stores unchecked, five runs judged by judgeLimit on each run\'s idle cores with the one-minute load pinned above the cores', (ctx) => {
  const bin = releaseLogic();
  const cores = cpus().length;
  const pinned = 2 * cores + 1.5;
  const { run, out } = measured(bin, pinned);
  const told = `${ID}: ${JSON.stringify(out)}\n${show(run)}`;
  expect(run.status, told).toBe(0);
  expect(out, told).not.toBeNull();
  const m = out!;
  expect(m.problems, `the checked and the unchecked stores run the same valid work on the fixture:\n${told}`).toEqual([]);
  expect(m.loads?.length, told).toBe(5);
  for (const load of m.loads ?? []) expect([load.start, load.end], `the load the judge reads beside each run is the pinned ${pinned}, above the ${cores} cores:\n${told}`).toEqual([pinned, pinned]);
  expect(m.idle?.length, `one idle reading a run:\n${told}`).toBe(5);
  const verdict = m.verdict?.status;
  expect(verdict, `the checked stores' step takes over 1.15x the unchecked stores' in all five runs:\n${told}`).not.toBe('FAIL');
  expect(verdict, `judgeLimit judges five readings:\n${told}`).not.toBe('BLOCKED');
  if (verdict === 'PASS') return;
  const idleOk = (m.idle ?? []).every((left) => typeof left === 'number' && left >= 1000);
  if (m.fit?.status === 'PASS' && idleOk) {
    expect(verdict, `on a fit reference Mac with a core or more idle over every run, the judge read INCONCLUSIVE (${m.verdict?.reason ?? ''}), where a load of ${pinned} decides nothing:\n${told}`).toBe('PASS');
  }
  ctx.skip(`INCONCLUSIVE: ${m.verdict?.reason ?? verdict}; this Mac's fitness: ${m.fit?.status} ${m.fit?.reason ?? ''}; idle over each run ${JSON.stringify(m.idle)}`);
},
// deadline: the release build, a few minutes cold, and about a minute of timed bakes, under the lane's 20-minute cap
18 * 60_000);
