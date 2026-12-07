import { createRequire, syncBuiltinESMExports } from 'node:module';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import {
  BUILD_LIMIT_MS, CLASS, CRITERION, NODES, RATE, READS, REPO, SETUP, STATS, TEST_LIMIT_MS, Tree, arr, binaries, brief, int,
  live, logicAnswers, median, modsLibrary, num, obj, pieceOf, scene, stepCeilings, str,
} from './helpers.ts';

const os = createRequire(import.meta.url)('node:os') as { loadavg: () => number[]; cpus: () => unknown[] };

interface Load { start: number; end: number }
interface Verdict { status: string; reason?: string }
interface Machine { model?: unknown; chip?: unknown; memoryBytes?: unknown; power?: unknown; lowPowerMode?: unknown; thermalState?: unknown; macosBuild?: unknown }
interface Reference { model: string; chip: string; memoryBytes: number }
interface Benchmark {
  fingerprint(): Machine;
  judgeLimit(input: { limit: number; runs: number[]; fingerprint: Machine; loads: Load[]; idle: (number | null)[] }): Verdict;
  idleMark(): unknown;
  idleSince(mark: unknown): number | null;
  references: Reference[];
}

const WARM = 120;
const RUNS = 5;
const FRAMES = 200;
const MOST = 600;
const RUN_MS = 250;
const STEPS = WARM + RUNS * MOST + 10;
const CHECKED = SETUP + 6;

const fit = (m: Machine, references: readonly Reference[]): boolean =>
  references.some((r) => r.model === m.model && r.chip === m.chip && r.memoryBytes === m.memoryBytes)
  && m.power === 'ac' && m.lowPowerMode === false && m.thermalState === 'nominal' && typeof m.macosBuild === 'string' && m.macosBuild !== '';

beforeAll(() => {
  try { binaries(); } catch {}
}, BUILD_LIMIT_MS); // deadline: a cold release build of deep-logic and deep-show

describe(`#953.7fa9a285 mods.lib@1: 2,000 total reads a step over a 500-node tree, against the casual class's step ceiling, read as the figure class's`, () => {
  it(`#953.7fa9a285 2,000 total reads a step over a 500-node tree of 2,000 modifiers, each step after a move or an add, stay under the casual class's 60 Hz step ceiling on the app, read as the figure class's, the class a game in a panel draws under, judged on a reference Mac`, async (ctx) => {
    const table = stepCeilings();
    const at60 = table[String(RATE)] ?? {};
    const ceiling = at60[CLASS]?.['app'];
    expect(typeof ceiling === 'number' && Number.isSafeInteger(ceiling) && ceiling > 0,
      `deep_kinds publishes the ${CLASS} class's ${RATE} Hz step ceiling on the app (#546's table), the one a casual game in a panel is held to; without it this criterion is never PASS. Classes at ${RATE} Hz: ${Object.keys(at60).join(', ') || 'none'}`).toBe(true);
    const [about] = logicAnswers([{ call: 'about' }]);
    const nsPerFuel = num(obj(about!['ns_per_fuel'], 'about.ns_per_fuel')['app'], 'about.ns_per_fuel.app');
    const limitMs = (ceiling as number) * nsPerFuel / 1e6;

    const mods = modsLibrary();
    const s = scene(mods.table, STEPS);
    const piece = pieceOf(mods, s, CLASS, ceiling as number);

    const [bakeReply] = logicAnswers([{ call: 'bake', piece, track: [], steps: CHECKED }]);
    expect(bakeReply!['ok'], `the piece bakes ${CHECKED} steps: ${brief(bakeReply)}`).toBe(true);
    expect(arr(bakeReply!['traps'] ?? [], 'bake.traps'), 'the bake traps nothing').toEqual([]);
    const baked = arr(bakeReply!['steps'], 'bake.steps').map((x, i) => obj(x, `bake.steps[${i}]`));
    const model = new Tree(mods.table);
    const wrong: string[] = [];
    for (let k = 0; k < CHECKED; k++) {
      for (const e of s.steps[k]!) model.apply(e);
      const step = baked.find((x) => x['step'] === k);
      if (!step) { wrong.push(`step ${k}: not in the bake`); continue; }
      const got = arr(obj(step['arrays'], `step ${k}.arrays`)['mods.totals'], `step ${k}: mods.totals`);
      const want = model.totals(NODES);
      if (got.length !== READS) { wrong.push(`step ${k}: ${got.length} totals read, not ${READS}`); continue; }
      const i = want.findIndex((w, j) => got[j] !== w);
      if (i >= 0) wrong.push(`step ${k}: node ${Math.floor(i / STATS.length)}'s ${STATS[i % STATS.length]} reads ${String(got[i])}, the recompute from the whole tree ${want[i]}`);
    }
    expect(wrong, `each step's ${READS} reads (${NODES} nodes × ${STATS.length} stats) equal a recompute from the whole tree`).toEqual([]);

    const cores = os.cpus().length;
    const planted = 2 * cores + 1;
    const realLoad = os.loadavg;
    os.loadavg = () => [planted, planted, planted];
    syncBuiltinESMExports();
    const session = live();
    try {
      const bench = await import(join(REPO, 'scripts', 'benchmark.mjs')) as unknown as Benchmark;
      const opened = await session.call({ call: 'view', piece, track: [], span: Math.ceil(STEPS / RATE) + 1 });
      expect(opened['ok'], `view opened the piece: ${brief(opened)}`).toBe(true);
      const id = str(opened['session'], 'view.session');
      let k = 0;
      const frame = async (): Promise<number | null> => {
        const f = await session.call({ call: 'frame', session: id, seek: (k + 0.5) / RATE });
        expect(f['ok'] ?? true, `frame ${k}: ${brief(f)}`).not.toBe(false);
        expect(f['traps'] ?? [], `frame ${k} traps nothing`).toEqual([]);
        k += 1;
        return f['steps'] === 1 ? int(f['eval_ns'], `frame ${k - 1}.eval_ns`) / 1e6 : null;
      };
      for (let w = 0; w < WARM; w++) await frame();
      const runs: number[] = [];
      const loads: Load[] = [];
      const idle: (number | null)[] = [];
      for (let run = 0; run < RUNS; run++) {
        const start = os.loadavg()[0]!;
        const mark = bench.idleMark();
        const longEnough = performance.now() + RUN_MS;
        const got: number[] = [];
        for (let n = 0; n < FRAMES || (n < MOST && performance.now() < longEnough); n++) {
          const ms = await frame();
          if (ms !== null) got.push(ms);
        }
        idle.push(bench.idleSince(mark));
        loads.push({ start, end: os.loadavg()[0]! });
        expect(got.length, `run ${run + 1}: at least ${FRAMES / 2} of its frames ran exactly one step`).toBeGreaterThanOrEqual(FRAMES / 2);
        runs.push(median(got));
      }
      expect(loads.every((l) => l.start > cores && l.end > cores), `the one-minute load the judge is given reads above the ${cores} cores at every run's start and end`).toBe(true);
      const machine = bench.fingerprint();
      const result = bench.judgeLimit({ limit: limitMs, runs, fingerprint: machine, loads, idle });
      const shown = `a step of ${READS} total reads over ${NODES} nodes: ${runs.map((r) => r.toFixed(4)).join(', ')} ms (median one-step frame CPU per run) against ${limitMs.toFixed(4)} ms, the ${CLASS} class's ${RATE} Hz app ceiling of ${String(ceiling)} fuel at ${nsPerFuel} ns per fuel unit; idle ${JSON.stringify(idle)} thousandths of a core; one-minute load ${loads.map((l) => `${l.start}/${l.end}`).join(', ')} on ${cores} cores; on ${String(machine.model)}: ${result.status}${result.reason ? ` (${result.reason})` : ''}`;
      console.log(`${CRITERION} ${shown}`);
      expect(result.status, `FAIL ${shown}`).not.toBe('FAIL');
      expect(result.status, `BLOCKED ${shown}`).not.toBe('BLOCKED');
      if (result.status === 'PASS') return;
      if (fit(machine, bench.references) && idle.every((x) => typeof x === 'number' && x >= 1000)) {
        expect(result.status, `on a fit reference Mac with a core or more idle over every run the judge reads the runs, not the load: ${shown}`).toBe('PASS');
      }
      ctx.skip(`INCONCLUSIVE ${shown}`);
    } finally {
      session.stop();
      os.loadavg = realLoad;
      syncBuiltinESMExports();
    }
  }, TEST_LIMIT_MS); // deadline: the release build's first use, a bake of 27 steps, and up to 3,120 live frames of 2,000 reads each
});
