import { syncBuiltinESMExports } from 'node:module';
import os from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  ALIVE, FRAME_60, ITEM, POS, REPO, UNITS, buildLogic, dropBuild, isObject, live, offsetsOf, oneShot, piece, program, show,
  type JsonObject, type JsonValue,
} from './helpers.ts';

const ID = '#546.a6787aef';
const LIMIT_MS = 4;
const WARM_FRAMES = 120;
const RUN_FRAMES = 600;
const RUNS = 5;
const SPAN_S = 60;

interface Load { start: number; end: number }
interface Machine { model?: unknown; chip?: unknown; memoryBytes?: unknown; power?: unknown; lowPowerMode?: unknown; thermalState?: unknown; macosBuild?: unknown }
interface Verdict { status: string; reason?: string }
interface Benchmark {
  references: { model: string; chip: string; memoryBytes: number }[];
  fingerprint(): Machine;
  idleMark(): unknown;
  idleSince(mark: unknown): number | null;
  judgeLimit(input: { limit: number; runs: number[]; fingerprint: Machine; loads: Load[]; idle: (number | null)[] }): Verdict;
}

const CORES = os.cpus().length;
const PLANTED_LOAD = CORES + 8;
const writableOs = os as unknown as { loadavg: () => number[] };
const realLoadavg = writableOs.loadavg;

let bin = '';
let buildError = '';
beforeAll(() => {
  const b = buildLogic();
  bin = b.bin;
  buildError = b.error;
}, 5_400_000); // deadline: a first release build of deep-logic takes many minutes on a cold target

afterAll(() => {
  writableOs.loadavg = realLoadavg;
  syncBuiltinESMExports();
  dropBuild();
});

const fitReference = (b: Benchmark, m: Machine): boolean =>
  b.references.some((r) => r.model === m.model && r.chip === m.chip && r.memoryBytes === m.memoryBytes)
  && m.power === 'ac' && m.lowPowerMode === false && m.thermalState === 'nominal' && typeof m.macosBuild === 'string' && m.macosBuild !== '';

describe(`${ID} a 600-unit item at 30 Hz with only linear and hold writes runs pipelined`, () => {
  it(`${ID} no render-worker frame of the pipelined 600-unit item at 30 Hz passes 4 ms`, async (ctx) => {
    expect(buildError, 'deep-logic builds (cargo build --release --locked --bin deep-logic)').toBe('');

    const probe = oneShot(bin, [{ call: 'check', piece: piece(program(null)) }]);
    if (typeof probe === 'string') expect.fail(`the layout probe's check ran: ${probe}`);
    const probeReply = probe[0]!;
    expect(probeReply['ok'], `the check admits the layout probe: ${show(probeReply).slice(0, 1500)}`).toBe(true);
    const at = offsetsOf(probeReply);
    if (typeof at === 'string') expect.fail(at);
    const units = piece(program(at));

    const pre = oneShot(bin, [{ call: 'check', piece: units }, { call: 'bake', piece: units, track: [], steps: 4 }]);
    if (typeof pre === 'string') expect.fail(`the check and bake of the 600-unit item ran: ${pre}`);
    const checked: JsonObject = pre[0]!;
    const baked: JsonObject = pre[1]!;
    expect(checked['ok'], `the check admits the 600-unit item: ${show(checked).slice(0, 1500)}`).toBe(true);
    const checkedItems = checked['items'];
    const item = isObject(checkedItems) ? checkedItems[ITEM] : undefined;
    expect(isObject(item) ? item['pipelined'] : undefined, `the check reads the 30 Hz item with one linear and one hold write as pipelined: ${show(item).slice(0, 600)}`).toBe(true);
    expect(baked['ok'], `the 600-unit item bakes 4 steps: ${show(baked).slice(0, 1500)}`).toBe(true);
    expect(baked['traps'], 'the 600-unit item steps without a trap').toEqual([]);
    const bakedSteps = baked['steps'];
    const fuel = (Array.isArray(bakedSteps) ? bakedSteps : []).map((s): JsonValue => {
      const its = isObject(s) ? s['items'] : undefined;
      const row = isObject(its) ? its[ITEM] : undefined;
      return isObject(row) ? row['fuel'] ?? null : null;
    });
    expect(fuel.length, `the bake records 4 steps of the item: ${show(fuel)}`).toBe(4);
    expect(fuel.every((f) => typeof f === 'number' && f > 0), `each step spends fuel on its 600 units: ${show(fuel)}`).toBe(true);

    writableOs.loadavg = () => [PLANTED_LOAD, PLANTED_LOAD, PLANTED_LOAD];
    syncBuiltinESMExports();
    const bench = (await import(pathToFileURL(join(REPO, 'scripts', 'benchmark.mjs')).href)) as Benchmark;

    const l = live(bin);
    try {
      const opened = await l.call({ call: 'view', piece: units, track: [], span: SPAN_S });
      expect(opened['ok'], `view opens the 600-unit item: ${show(opened).slice(0, 1500)}`).toBe(true);
      const session = String(opened['session']);
      const openedItems = opened['items'];
      const openedItem = isObject(openedItems) ? openedItems[ITEM] : undefined;
      expect(isObject(openedItem) ? openedItem['pipelined'] : undefined, 'the live view runs the item pipelined').toBe(true);

      let n = 0;
      const wrong: string[] = [];
      const frame = async (): Promise<number> => {
        n += 1;
        const f = await l.call({ call: 'frame', session, play: true });
        const drawsIn = f['draws'];
        const draws: JsonObject = isObject(drawsIn) ? drawsIn : {};
        const pos = draws[POS], alive = draws[ALIVE];
        if (f['ok'] !== true) wrong.push(`frame ${n} failed: ${show(f).slice(0, 600)}`);
        else if (f['t'] !== n * FRAME_60) wrong.push(`frame ${n} landed at ${show(f['t'])} flicks, not ${n * FRAME_60}`);
        else if (f['stale'] !== false) wrong.push(`frame ${n} at ${show(f['t'])} is stale`);
        else if (!isObject(f['ended'])) wrong.push(`frame ${n} came from a render worker that is not the pipelined one (no ended): ${Object.keys(f).join(', ')}`);
        else if (!Array.isArray(pos) || pos.length !== UNITS || !Array.isArray(alive) || alive.length !== UNITS) wrong.push(`frame ${n} draws ${POS} x ${Array.isArray(pos) ? pos.length : 'none'} and ${ALIVE} x ${Array.isArray(alive) ? alive.length : 'none'}, not ${UNITS} each`);
        const ns = f['eval_ns'];
        if (typeof ns !== 'number' || !Number.isFinite(ns) || ns < 0) {
          wrong.push(`frame ${n} reports no render-worker time (eval_ns ${show(ns)})`);
          return Number.NaN;
        }
        return ns / 1e6;
      };

      for (let k = 0; k < WARM_FRAMES; k++) await frame();
      const runs: number[] = [];
      const loads: Load[] = [];
      const idle: (number | null)[] = [];
      const worst: string[] = [];
      for (let r = 0; r < RUNS; r++) {
        const start = os.loadavg()[0]!;
        const mark = bench.idleMark();
        const t0 = performance.now();
        let max = 0, worstAt = 0;
        for (let k = 0; k < RUN_FRAMES; k++) {
          const ms = await frame();
          if (!(ms <= max)) { max = ms; worstAt = n; }
        }
        const wall = performance.now() - t0;
        idle.push(bench.idleSince(mark));
        loads.push({ start, end: os.loadavg()[0]! });
        runs.push(max);
        worst.push(`run ${r + 1}: worst frame ${worstAt} at ${max.toFixed(3)} ms over ${RUN_FRAMES} frames in ${wall.toFixed(0)} ms`);
      }
      expect(wrong, 'every frame lands on its 1/60 s playhead, from the pipelined render worker, drawing 600 units').toEqual([]);

      const machine = bench.fingerprint();
      const fit = fitReference(bench, machine);
      const idleOk = idle.every((x) => typeof x === 'number' && x >= 1000);
      const result = bench.judgeLimit({ limit: LIMIT_MS, runs, fingerprint: machine, loads, idle });
      const shown = `the pipelined 600-unit item's worst render-worker frame per run: ${runs.map((x) => x.toFixed(3)).join(', ')} ms against ${LIMIT_MS} ms (${worst.join('; ')}); cores idle per run ${show(idle)} thousandths; one-minute load planted at ${PLANTED_LOAD} on ${CORES} cores, read ${loads.map((x) => `${x.start}/${x.end}`).join(', ')}; on ${String(machine.model)} macOS ${String(machine.macosBuild)}, fit reference ${fit}: ${result.status}${result.reason ? ` (${result.reason})` : ''}`;
      console.log(`${ID} ${shown}`);
      expect(result.status, `FAIL ${shown}`).not.toBe('FAIL');
      if (result.status === 'PASS') return;
      if (fit && idleOk) expect(result.status, `a fit reference Mac with a core or more idle over every run reads ${result.status}, not PASS: ${shown}`).toBe('PASS');
      else ctx.skip(`INCONCLUSIVE ${shown}`);
    } finally {
      l.stop();
    }
  }, 5_400_000); // deadline: the release build may land in this test's time, then 3,120 live frames of 600 units
});
