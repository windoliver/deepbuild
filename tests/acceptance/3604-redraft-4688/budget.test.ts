import { createRequire, syncBuiltinESMExports } from 'node:module';
import type * as OsModule from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it, type TestContext } from 'vitest';
import { BOARD, CONTROL, CHAINS, RATE, headBytes, index, program, sha256, writesOf, type Circuit, type JsonObject, type JsonValue } from './board.ts';
import { REPO, drop, isObj, live, median, releaseLogic, scratch, show, type Live } from './live.ts';

const ID = '#3604.8683c04d';
const LIMIT_MS = 0.1;
const STEPS_PER_FRAME = 10;
const WARM_ROUNDS = 100;
const MIN_ROUNDS = 50;
const MAX_ROUNDS = 600;
const RUN_MS = 500;
const SPAN_S = 600;
const ITEM = 'board';

const os = createRequire(import.meta.url)('node:os') as typeof OsModule;
const realLoadavg = os.loadavg;
const CORES = os.cpus().length;
const PLANTED_LOAD = 2 * CORES + 1;
Object.defineProperty(os, 'loadavg', { value: (): number[] => [PLANTED_LOAD, PLANTED_LOAD, PLANTED_LOAD], configurable: true, writable: true, enumerable: true });
syncBuiltinESMExports();
afterAll(() => {
  Object.defineProperty(os, 'loadavg', { value: realLoadavg, configurable: true, writable: true, enumerable: true });
  syncBuiltinESMExports();
});

interface Load { start: number; end: number }
interface IdleMark { at: number; ticks: unknown }
interface Verdict { status: string; reason?: string }
interface Benchmark {
  fingerprint(): Record<string, unknown>;
  idleMark(): IdleMark;
  idleSince(mark: IdleMark): number | null;
  judgeLimit(input: { limit: number; runs: number[]; fingerprint: Record<string, unknown>; loads: Load[]; idle: (number | null)[] }): Verdict;
}

interface Lib { name: string; asset: string }
async function referenceLibrary(s: Live): Promise<Lib> {
  const reply = await s.call({ call: 'first_party' });
  expect(reply['ok'], `first_party lists the build's first-party packs: ${show(reply)}`).toBe(true);
  const listed = reply['packs'];
  const packs = Array.isArray(listed) ? listed.filter(isObj) : [];
  const declares = (p: JsonObject): boolean => {
    const i = p['interfaces'];
    return isObj(i) && isObj(i['circuit@2']);
  };
  const pack = packs.find(declares);
  expect(pack, `a first-party pack declares circuit@2: ${packs.map((p) => `${String(p['name'])}@${String(p['version'])}`).join(', ')}`).toBeDefined();
  const held = pack === undefined ? undefined : pack['libs'];
  const libs = isObj(held) ? Object.entries(held) : [];
  const implementsIt = (e: JsonValue): boolean => {
    if (!isObj(e)) return false;
    const claims = e['implements'];
    return Array.isArray(claims) && claims.includes('circuit@2');
  };
  const refs = libs.filter(([, e]) => implementsIt(e));
  expect(refs.length, `circuit@2's pack carries one library that implements it: ${show(held)}`).toBe(1);
  const [name, entry] = refs[0]!;
  const asset = isObj(entry) ? entry['asset'] : undefined;
  expect(typeof asset, `${name} names its asset`).toBe('string');
  return { name, asset: String(asset) };
}

function piece(c: Circuit, solves: boolean, lib: Lib): JsonObject {
  const bytes = program(c, solves);
  const sha = sha256(bytes);
  return {
    seed: 3604,
    controls: { [CONTROL]: { kind: 'slider' } },
    items: {
      [ITEM]: {
        kind: 'logic@1',
        params: {
          program: sha, step_rate: RATE, reads: [CONTROL], writes: writesOf(c), circuit: c as unknown as JsonValue,
          budget: { fuel: 10_000_000 }, links: [{ name: lib.name, asset: lib.asset }],
        },
      },
    },
    assets: { [sha]: bytes.toString('base64') },
  };
}

type Arrays = Record<string, number[]>;
function arraysAt(reply: JsonObject, step: number): Arrays {
  expect(reply['ok'], `playback ran the board: ${show(reply)}`).toBe(true);
  const listed = reply['arrays'];
  const rows = Array.isArray(listed) ? listed.filter(isObj) : [];
  const row = rows.find((r) => r['step'] === step);
  expect(row, `playback gave step ${step}'s arrays`).toBeDefined();
  const held = row === undefined ? undefined : row['arrays'];
  const out: Arrays = {};
  if (!isObj(held)) return out;
  for (const [k, v] of Object.entries(held)) if (k.startsWith(`${ITEM}.`) && Array.isArray(v)) out[k.slice(ITEM.length + 1)] = v.map((x) => (typeof x === 'number' ? x : Number.NaN));
  return out;
}
const at = (a: Arrays, name: string, i: number): number => {
  const v = a[name]?.[i];
  expect(typeof v, `the board's ${name}[${i}] is a number`).toBe('number');
  return v as number;
};
const rel = (got: number, want: number): number => Math.abs(got - want) / Math.abs(want);

async function solvesTheBoard(s: Live, busy: JsonObject): Promise<void> {
  const reply = await s.call({ call: 'playback', piece: busy, track: [], steps: 3, at: [0, 2] });
  const lamp = 60 / 230;
  for (const k of [0, 2]) {
    const a = arraysAt(reply, k);
    const i = (id: string): number => at(a, 'i_rms', index(BOARD, id));
    const shown = `step ${k}: the stair lamp ${i('stair_lamp')} A, lamps behind the RCDs ${i('lamp0a')} and ${i('lamp1b')} A, the bell ${i('bell')} A, the transformer's primary ${i('transformer')} A and secondary ${at(a, 'i2_rms', index(BOARD, 'transformer'))} A, RCD residuals ${at(a, 'residual', index(BOARD, 'rcd0'))} and ${at(a, 'residual', index(BOARD, 'rcd1'))} A`;
    expect([
      rel(i('stair_lamp'), lamp) <= 1e-9,
      rel(i('lamp0a'), lamp) <= 1e-9,
      rel(i('lamp1b'), lamp) <= 1e-9,
      rel(i('rcd0'), 2 * lamp) <= 1e-9,
      rel(i('bell'), 0.5) <= 1e-9,
      rel(at(a, 'i2_rms', index(BOARD, 'transformer')), 0.5) <= 1e-9,
      rel(i('transformer'), (0.5 * 6) / 115) <= 1e-9,
      Math.abs(at(a, 'residual', index(BOARD, 'rcd0'))) <= 1e-9,
      Math.abs(at(a, 'residual', index(BOARD, 'rcd1'))) <= 1e-9,
    ], `${shown}: by hand 0.26087, 0.26087, 0.26087, 0.52174 (rcd0), 0.5, 0.5, 0.026087, 0, 0`).toEqual([true, true, true, true, true, true, true, true, true]);
    const breakers = Array.from({ length: 8 }, (_, j) => i(`breaker${j}`));
    expect(rel(i('mains'), breakers.reduce((x, y) => x + y, 0)) <= 1e-9, `step ${k}: the source gives ${i('mains')} A, the eight breakers carry ${breakers.join(', ')} A`).toBe(true);
    expect(breakers.every((b) => b > 0 && b < 16), `step ${k}: each breaker carries current under its 16 A: ${breakers.join(', ')}`).toBe(true);
    const p = (id: string): number => at(a, 'p', index(BOARD, id));
    const taken = BOARD.parts.filter((x) => x.id !== 'mains').reduce((sum, x) => sum + p(x.id), 0);
    expect(rel(p('mains'), taken) <= 1e-6 && taken > 1000, `step ${k}: the source gives ${p('mains')} W and the parts take ${taken} W`).toBe(true);
    const on = (id: string): number => at(a, 'on', index(BOARD, id));
    const ways = ['top', 'middle_a', 'middle_b', 'bottom'].map(on);
    const closed = [...Array.from({ length: 8 }, (_, j) => on(`breaker${j}`)), on('rcd0'), on('rcd1')];
    expect([closed, ways], `step ${k}: every breaker and RCD closed, every changeover at a`).toEqual([Array.from({ length: 10 }, () => 1), [1, 1, 1, 1]]);
  }
  const judged = await s.call({ call: 'judge', piece: busy, track: [], steps: 3 });
  expect(judged['ok'], `judge ran the board: ${show(judged)}`).toBe(true);
  const items = judged['items'];
  const item = isObj(items) ? items[ITEM] : undefined;
  const held = isObj(item) ? item['rules'] : undefined;
  const rules: JsonObject = isObj(held) ? held : {};
  for (const code of ['circuit.kcl', 'circuit.power', 'circuit.breaker', 'circuit.rcd']) {
    const r = rules[code];
    expect(isObj(r) ? r['verdict'] : undefined, `${code} on the board: ${show(r)}`).toBe('PASS');
  }
}

// deadline: a cold release build of deep-logic and about a minute of frames, well inside the lane's 20-minute cap
const TEST_MS = 960_000;

describe(`${ID} a circuit of 64 nodes and 128 parts with 8 breakers, 2 RCDs, 4 changeovers and a transformer, a step on the reference Mac`, () => {
  it(`${ID} a circuit of 64 nodes and 128 parts with 8 breakers, 2 RCDs, 4 changeovers and a transformer solves in under 0.1 ms a step, judged on each run's idle cores`, async (ctx: TestContext) => {
    const kinds = BOARD.parts.map((p) => p.kind);
    const count = (k: string): number => kinds.filter((x) => x === k).length;
    expect([BOARD.nodes.length, BOARD.parts.length, new Set(BOARD.parts.map((p) => p.id)).size, new Set(BOARD.nodes).size, count('breaker'), count('rcd'), count('changeover'), count('transformer')],
      `the board: nodes, parts, distinct part IDs, distinct nodes, breakers, RCDs, changeovers, transformers (chains of ${CHAINS.join(', ')} nodes)`).toEqual([64, 128, 128, 64, 8, 2, 4, 1]);
    expect(headBytes(BOARD), 'circuit.state@2\'s head for 64 nodes and 128 parts').toBe(13_312);

    const dir = scratch();
    const sessions: Live[] = [];
    try {
      const bin = releaseLogic(dir);
      const probe = live(bin);
      sessions.push(probe);
      const lib = await referenceLibrary(probe);
      const busy = piece(BOARD, true, lib);
      const idlePiece = piece(BOARD, false, lib);
      await solvesTheBoard(probe, busy);

      const sides = [{ what: 'solving', p: busy }, { what: 'idle', p: idlePiece }];
      const views: { s: Live; id: string }[] = [];
      for (const side of sides) {
        const s = live(bin);
        sessions.push(s);
        const opened = await s.call({ call: 'view', piece: side.p, track: [], span: SPAN_S });
        expect(opened['ok'], `view opened the ${side.what} board: ${show(opened)}`).toBe(true);
        views.push({ s, id: String(opened['session']) });
      }
      let k = 0;
      const round = async (): Promise<(number | null)[]> => {
        k += 1;
        const out: (number | null)[] = [];
        for (const [i, v] of views.entries()) {
          const f = await v.s.call({ call: 'frame', session: v.id, seek: (k * STEPS_PER_FRAME) / RATE });
          const traps = f['traps'] ?? [];
          if (!Array.isArray(traps) || traps.length > 0 || f['ok'] === false) expect([f['ok'], traps], `the ${sides[i]!.what} frame ${k} runs and traps nothing: ${show(f)}`).toEqual([undefined, []]);
          const stepped = f['steps'];
          const spent = f['eval_ns'];
          const steps = typeof stepped === 'number' ? stepped : 0;
          const ns = typeof spent === 'number' ? spent : Number.NaN;
          out.push(steps > 0 && Number.isFinite(ns) ? ns / steps / 1e6 : null);
        }
        return out;
      };

      const { fingerprint, idleMark, idleSince, judgeLimit } = (await import(join(REPO, 'scripts', 'benchmark.mjs'))) as Benchmark;
      for (let w = 0; w < WARM_ROUNDS; w++) await round();
      const runs: number[] = [];
      const loads: Load[] = [];
      const idle: (number | null)[] = [];
      const counts: string[] = [];
      for (let run = 0; run < 5; run++) {
        const start = os.loadavg()[0]!;
        const mark = idleMark();
        const began = performance.now();
        const got: number[][] = [[], []];
        let rounds = 0;
        while (rounds < MIN_ROUNDS || (performance.now() - began < RUN_MS && rounds < MAX_ROUNDS)) {
          (await round()).forEach((x, i) => { if (x !== null) got[i]!.push(x); });
          rounds += 1;
        }
        idle.push(idleSince(mark));
        loads.push({ start, end: os.loadavg()[0]! });
        expect(got.map((g) => g.length >= 30), `at least 30 frames that stepped on each side in run ${run + 1}`).toEqual([true, true]);
        counts.push(`${rounds}`);
        runs.push(Math.max(0, median(got[0]!) - median(got[1]!)));
      }

      const machine = fingerprint();
      const result = judgeLimit({ limit: LIMIT_MS, runs, fingerprint: machine, loads, idle });
      const told = `a step of the 64-node, 128-part board (the solving item's median ms a step less the idle twin's): ${runs.map((r) => r.toFixed(5)).join(', ')} ms against ${LIMIT_MS} ms, over ${counts.join(', ')} rounds of ${STEPS_PER_FRAME} steps a side; cores idle over each run ${idle.map((c) => (c === null ? 'unread' : (c / 1000).toFixed(2))).join(', ')}; one-minute load planted at ${PLANTED_LOAD} on ${CORES} cores; on ${String(machine['model'])}: ${result.status}${result.reason ? ` (${result.reason})` : ''}`;
      console.log(`${ID} ${told}`);
      expect(result.status, `FAIL ${told}`).not.toBe('FAIL');
      if (result.status === 'PASS') return;
      const fit = judgeLimit({ limit: 1, runs: [0, 0, 0, 0, 0], fingerprint: machine, loads: runs.map(() => ({ start: 0, end: 0 })), idle: runs.map(() => 1000) }).status === 'PASS';
      const unloaded = idle.every((c) => c !== null && c >= 1000);
      if (result.status === 'INCONCLUSIVE' && !(fit && unloaded)) {
        ctx.skip(`INCONCLUSIVE ${told}`);
        return;
      }
      expect(result.status, `a fit reference Mac whose every run left a core or more idle reads ${result.status}, which only a judge that read something besides the runs and their idle cores (the planted one-minute load, ${PLANTED_LOAD}) gives: ${told}`).toBe('PASS');
    } finally {
      for (const s of sessions) s.stop();
      drop(dir);
    }
  }, TEST_MS);
});
