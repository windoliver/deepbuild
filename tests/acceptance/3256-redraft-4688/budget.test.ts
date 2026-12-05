import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createRequire, syncBuiltinESMExports } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { CRATES, HERE, REPO, build, dependencyPairs, lane, lockPackages, manifestDependencies, sides, type Built, type LaneRun, type Side } from './helpers.ts';

const ID = '#3256.029810e0';
const LIMIT_MS = 5000;
const RUNS = 5;

const require = createRequire(import.meta.url);
const os = require('node:os') as { loadavg: () => number[]; cpus: () => unknown[] };
const CORES = os.cpus().length;
const PLANTED_LOAD = CORES + 8;
os.loadavg = () => [PLANTED_LOAD, PLANTED_LOAD, PLANTED_LOAD];
syncBuiltinESMExports();

interface IdleMark { at: number; ticks: unknown }
interface Load { start: number; end: number }
interface Judged { status: string; reason?: string }
interface Benchmark {
  fingerprint(): unknown;
  idleMark(): IdleMark;
  idleSince(mark: IdleMark): number | null;
  judgeLimit(input: { limit: number; runs: number[]; fingerprint: unknown; loads: Load[]; idle: (number | null)[] }): Judged;
}

const scratch = mkdtempSync(join(tmpdir(), 'deep-3256-redraft-4688-'));
afterAll(() => rmSync(scratch, { recursive: true, force: true }));

let builds: Promise<[Built, Built]> | null = null;
let mode = '';

const ready = (): Promise<[Built, Built]> => {
  if (!builds) {
    const found = sides();
    mode = found.mode;
    console.log(`compared: ${mode}`);
    builds = Promise.all([build(found.change), build(found.base)]);
  }
  return builds;
};

const oneLine = (side: Side, run: LaneRun): string => `${side.name} ${side.sha.slice(0, 12)}: ${(run.ms / 1000).toFixed(2)} s, exit ${run.status}, ${run.layoutTests} shader_layout tests passed`;

const tail = (run: LaneRun): string => run.output.split('\n').filter((line) => /FAILED|panicked|error/.test(line)).slice(-30).join('\n');

describe(`${ID} the three crates' unit lanes against the merge base, with no GPU device opened and no dependency added`, () => {
  it(`${ID} no dependency is added: the change's Cargo.lock holds no package the merge base's lacks, and none of the three crates' manifests names a dependency the merge base's doesn't`, () => {
    const pairs = dependencyPairs();
    for (const pair of pairs) {
      const before = lockPackages(pair.then('Cargo.lock'));
      const added = [...lockPackages(pair.now('Cargo.lock'))].filter((entry) => !before.has(entry)).sort();
      console.log(`Cargo.lock packages added, ${pair.what}: ${added.length ? added.join(', ') : 'none'}`);
      expect(added, `packages in Cargo.lock that the earlier side lacks, ${pair.what}`).toEqual([]);
      const named = CRATES.flatMap((crate) => {
        const manifest = `crates/${crate}/Cargo.toml`;
        const was = manifestDependencies(pair.then(manifest));
        return [...manifestDependencies(pair.now(manifest))].filter((dependency) => !was.has(dependency)).map((dependency) => `${crate}: ${dependency}`);
      }).sort();
      console.log(`dependencies the three crates' manifests add, ${pair.what}: ${named.length ? named.join(', ') : 'none'}`);
      expect(named, `dependencies the three crates' Cargo.toml name that the earlier side's don't, ${pair.what}`).toEqual([]);
    }
  });

  it(`${ID} the layout lane opens no GPU device: run under a probe that records every Metal device opened, each crate's shader_layout tests pass and the probe records none, while a program that opens one is recorded`, async (ctx) => {
    if (process.platform !== 'darwin') ctx.skip(`INCONCLUSIVE: the probe interposes Metal's device calls, and this host is ${process.platform}, not macOS`);
    const [now] = await ready();
    const probe = join(scratch, 'metal-probe.dylib');
    const control = join(scratch, 'metal-control');
    for (const [args, what] of [[['-dynamiclib', '-framework', 'Metal', '-o', probe, join(HERE, 'metal-probe.c')], 'the probe'], [['-framework', 'Metal', '-o', control, join(HERE, 'metal-control.c')], 'the control']] as const) {
      const cc = spawnSync('cc', [...args], {
        encoding: 'utf8',
        // deadline: one small C compile
        timeout: 120_000,
      });
      if (cc.status !== 0) throw Error(`BLOCKED: cc could not build ${what}: ${cc.error?.message ?? ''} ${(cc.stderr ?? '').slice(-1500)}`);
    }
    const controlLog = join(scratch, 'control.log');
    spawnSync(control, [], {
      env: { ...process.env, DYLD_INSERT_LIBRARIES: probe, PROBE_3256_LOG: controlLog },
      // deadline: one Metal device opened by a small program
      timeout: 60_000,
    });
    const caught = existsSync(controlLog) ? readFileSync(controlLog, 'utf8') : '';
    expect(caught, 'the probe records the control program opening the system default Metal device').toMatch(/MTLCreateSystemDefaultDevice/);

    const log = join(scratch, 'layout.log');
    const passed = new Map<string, number>(CRATES.map((crate) => [crate, 0]));
    for (const executable of now.executables) {
      const run = spawnSync(executable.path, ['shader_layout'], {
        cwd: executable.dir,
        encoding: 'utf8',
        maxBuffer: 64 * 1024 * 1024,
        env: { ...process.env, CARGO_MANIFEST_DIR: executable.dir, CARGO_PKG_NAME: executable.crate, DYLD_INSERT_LIBRARIES: probe, PROBE_3256_LOG: log },
        // deadline: one test executable's shader_layout tests
        timeout: 300_000,
      });
      const output = `${run.stdout ?? ''}${run.stderr ?? ''}`;
      expect(run.status, `${executable.crate}'s ${executable.path} shader_layout passes under the probe: ${output.slice(-2000)}`).toBe(0);
      const count = [...output.matchAll(/test result: ok\. (\d+) passed/g)].reduce((sum, match) => sum + Number(match[1] ?? 0), 0);
      passed.set(executable.crate, (passed.get(executable.crate) ?? 0) + count);
    }
    console.log(`shader_layout tests passed under the probe (${now.side.how}): ${[...passed].map(([crate, n]) => `${crate} ${n}`).join(', ')}`);
    expect([...passed].filter(([, n]) => n === 0).map(([crate]) => crate), 'each of the three crates runs shader_layout tests').toEqual([]);
    const opened = existsSync(log) ? readFileSync(log, 'utf8').trim() : '';
    expect(opened, 'Metal devices the layout lane opened, one line per call, as the probe records them').toBe('');
  // deadline: both sides' release builds when this test starts them, two small compiles and the three crates' shader_layout tests
  }, 900_000);

  it(`${ID} budget: the three crates' unit lanes take under 5 s more than the merge base's, five runs after a warm-up judged by judgeLimit on each run's idle cores`, async (ctx) => {
    const { fingerprint, idleMark, idleSince, judgeLimit } = (await import(join(REPO, 'scripts', 'benchmark.mjs'))) as Benchmark;
    const [nowBuilt, thenBuilt] = await ready();
    const [now, then] = [nowBuilt.side, thenBuilt.side];
    const pair = (round: number): [LaneRun, LaneRun] => {
      if (round % 2) {
        const theirs = lane(then);
        return [lane(now), theirs];
      }
      const mine = lane(now);
      return [mine, lane(then)];
    };
    const [warmMine, warmTheirs] = pair(0);
    console.log(`warm-up: ${oneLine(now, warmMine)}; ${oneLine(then, warmTheirs)}`);
    const runs: number[] = [];
    const loads: Load[] = [];
    const idle: (number | null)[] = [];
    const shown: string[] = [];
    for (let round = 1; round <= RUNS; round++) {
      const start = os.loadavg()[0] ?? PLANTED_LOAD;
      const mark = idleMark();
      const [mine, theirs] = pair(round);
      idle.push(idleSince(mark));
      loads.push({ start, end: os.loadavg()[0] ?? PLANTED_LOAD });
      if (mine.status !== 0) throw Error(`BLOCKED: the change's unit lanes failed in run ${round} (${oneLine(now, mine)}):\n${tail(mine)}`);
      if (theirs.status !== 0) throw Error(`BLOCKED: the merge base's unit lanes failed in run ${round} (${oneLine(then, theirs)}):\n${tail(theirs)}`);
      expect(mine.layoutTests, `the change's timed lanes run its shader_layout tests (${oneLine(now, mine)})`).toBeGreaterThan(0);
      runs.push(Math.max(0, mine.ms - theirs.ms));
      shown.push(`run ${round}: ${oneLine(now, mine)}; ${oneLine(then, theirs)}`);
    }
    const machine = fingerprint();
    const probe = judgeLimit({
      limit: 1,
      runs: [0, 0, 0, 0, 0],
      fingerprint: machine,
      loads: Array.from({ length: RUNS }, () => ({ start: 0, end: 0 })),
      idle: Array.from({ length: RUNS }, () => CORES * 1000),
    });
    const fit = probe.status === 'PASS';
    const verdict = judgeLimit({ limit: LIMIT_MS, runs, fingerprint: machine, loads, idle });
    const told = `${mode}; ${shown.join('; ')}; ms more than the merge base ${runs.map((ms) => ms.toFixed(0)).join(', ')} against ${LIMIT_MS}; cores idle over each run ${idle.map((cores) => (cores === null ? 'unread' : (cores / 1000).toFixed(2))).join(', ')}; one-minute loads planted at ${PLANTED_LOAD} on ${CORES} cores; machine ${fit ? 'fit to judge' : `not fit to judge (${probe.reason ?? probe.status})`}: ${verdict.status}${verdict.reason ? ` (${verdict.reason})` : ''}`;
    console.log(told);
    expect(verdict.status, told).not.toBe('FAIL');
    if (verdict.status === 'PASS') return;
    const unloaded = idle.every((cores) => cores !== null && cores >= 1000);
    if (verdict.status === 'INCONCLUSIVE' && !(fit && unloaded)) ctx.skip(`INCONCLUSIVE: ${told}`);
    expect(verdict.status, `on a reference Mac fit to judge, with every run leaving a core or more idle, the judge decides: ${told}`).toBe('PASS');
  // deadline: both sides' release builds when no earlier test started them, one warm-up and five runs of both sides' unit lanes
  }, 1_200_000);
});
