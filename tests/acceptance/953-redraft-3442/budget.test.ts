import { loadavg } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  FUEL_CAP, REPO, arr, bakeOf, bins, budgetOf, ceilingOf, fuelOf, isObject, obj, onMac, prebuild, sha256, show, stepTable, str, type JsonObject,
} from '../546/helpers.ts';
import { budgetsText } from '../../../scripts/budget-tasks.mjs';
import { DEADLINE_MS, ID, IFACE, decoded, firstParty, type Mods } from './helpers.ts';

prebuild(() => { bins(); });

const CLASS = 'figure';
const RATE = 60;
const ITEM = 'mods';
const NODES = 500;
const STATS = ['attack', 'defense', 'speed', 'morale'];
const READS = NODES * STATS.length;
const ROWS = 2_000;
const ADDS_A_STEP = 125;
const SETUP = 1 + ROWS / ADDS_A_STEP;
const MEASURED = 20;
const STEPS = SETUP + MEASURED;

const fnv1a = (text: string): number => {
  let h = 0x811c9dc5;
  for (const b of Buffer.from(text, 'utf8')) h = Math.imul(h ^ b, 0x01000193) >>> 0;
  return h;
};

const TABLE = 'units';
const COLUMNS = ['kind', 'level', 'attack', 'defense', 'speed'];
const CATALOG: Record<string, Record<string, number>> = Object.fromEntries(Array.from({ length: 16 }, (_, i) => [`r${i}`, {
  kind: 1 + (i % 4), level: 1 + ((i * 5) % 9), attack: 4 + ((i * 7) % 17), defense: ((i * 11) % 13) - 3, speed: 2 + ((i * 3) % 8),
}]));
const NOBODY = 'nobody';

function catalogBytes(): Buffer {
  const names = ['id', ...COLUMNS].sort((a, b) => fnv1a(a) - fnv1a(b));
  const ids = Object.keys(CATALOG).sort((a, b) => fnv1a(a) - fnv1a(b));
  expect(new Set(names.map(fnv1a)).size === names.length && new Set([...ids, NOBODY].map(fnv1a)).size === ids.length + 1, 'the catalog\'s column and row names hash apart').toBe(true);
  const dir = 20 + 12 + 16 * names.length;
  const end = dir + 4 * ids.length * names.length;
  const b = Buffer.alloc(end);
  b.write('TBLE', 0, 'latin1');
  b.writeUInt32LE(1, 4);
  b.writeUInt32LE(1, 8);
  b.writeUInt32LE(end, 12);
  b.writeUInt32LE(fnv1a(TABLE), 20);
  b.writeUInt32LE(ids.length, 24);
  b.writeUInt32LE(names.length, 28);
  names.forEach((c, j) => {
    const at = dir + 4 * ids.length * j;
    b.writeUInt32LE(fnv1a(c), 32 + 16 * j);
    b.writeUInt32LE(at, 40 + 16 * j);
    ids.forEach((id, k) => (c === 'id' ? b.writeUInt32LE(fnv1a(id), at + 4 * k) : b.writeInt32LE(CATALOG[id]![c]!, at + 4 * k)));
  });
  return b;
}

interface Filter { column: string; cmp: number; value: number }
interface Row { source: number; stat: number; op: number; reach: number; value: number; filters: Filter[]; unit: number; count: number }
type Edit = { op: 'attach'; node: number; parent: number; row: string } | { op: 'add'; row: Row } | { op: 'tick'; boundary: number };
interface Step { edits: Edit[]; read: boolean }

class World {
  parent: number[] = [];
  attached: boolean[] = [];
  rowOf: string[] = [];
  rows: (Row & { alive: boolean; left: number })[] = [];

  apply(e: Edit): void {
    if (e.op === 'attach') {
      this.attached[e.node] = true;
      this.parent[e.node] = e.parent;
      this.rowOf[e.node] = e.row;
    } else if (e.op === 'add') {
      this.rows.push({ ...e.row, alive: true, left: e.row.count });
    } else {
      for (const r of this.rows) if (r.alive && r.unit === e.boundary + 1 && --r.left === 0) r.alive = false;
    }
  }

  chain(n: number): number[] {
    const out = [n];
    for (let p = this.parent[n] ?? -1; p >= 0; p = this.parent[p] ?? -1) out.push(p);
    return out;
  }

  cell(n: number, column: string): number | null {
    const r = CATALOG[this.rowOf[n] ?? NOBODY];
    return r && column in r ? r[column]! : null;
  }

  totals(): number[] {
    const chains = Array.from({ length: NODES }, (_, n) => this.chain(n));
    const above = chains.map((c) => new Set(c.slice(1)));
    const side = chains.map((c) => c[c.length - 1]!);
    const live = chains.map((c) => c.every((x) => this.attached[x] === true));
    const byStat = STATS.map((_, s) => this.rows.map((r, id) => ({ r, id })).filter(({ r }) => r.alive && r.stat === s && live[r.source]));
    const out: number[] = [];
    for (let n = 0; n < NODES; n++) {
      for (let s = 0; s < STATS.length; s++) {
        const base = this.cell(n, STATS[s]!) ?? 0;
        if (!live[n]) { out.push(base); continue; }
        let add = 0; let pct = 0; let set: { key: number; value: number } | null = null; let cap: number | null = null;
        for (const { r, id } of byStat[s]!) {
          const reaches = r.reach === 0 ? above[n]!.has(r.source) : r.reach === 1 ? side[r.source] === side[n] && n !== side[n] : true;
          if (!reaches) continue;
          const held = r.filters.every((f) => {
            const v = this.cell(n, f.column);
            return v !== null && (f.cmp === 0 ? v === f.value : f.cmp === 1 ? v >= f.value : v <= f.value);
          });
          if (!held) continue;
          if (r.op === 0) add += r.value;
          else if (r.op === 1) pct += r.value;
          else if (r.op === 2) { const key = r.source * 4096 + id; if (set === null || key > set.key) set = { key, value: r.value }; }
          else if (cap === null || r.value < cap) cap = r.value;
        }
        let x = set ? set.value * 100 : (base + add) * (100 + pct);
        if (cap !== null && cap * 100 < x) x = cap * 100;
        out.push(Math.trunc(x / 100));
      }
    }
    return out;
  }
}

function plan(): { steps: Step[]; want: Map<number, number[]> } {
  let x = 953 >>> 0;
  const next = (): number => { x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0; return x / 4294967296; };
  const int = (lo: number, hi: number): number => lo + Math.floor(next() * (hi - lo + 1));
  const pick = <T>(xs: readonly T[]): T => xs[Math.floor(next() * xs.length)]!;
  const names = Object.keys(CATALOG);
  const rowOf = Array.from({ length: NODES }, () => (next() < 0.92 ? pick(names) : NOBODY));
  const row = (): Row => {
    const op = pick([0, 0, 1, 2, 3]);
    const value = op === 0 ? int(-9, 9) : op === 1 ? int(-40, 80) : op === 2 ? int(-5, 30) : int(0, 25);
    const filters = Array.from({ length: next() < 0.6 ? 0 : int(1, 2) }, () => ({ column: pick(['kind', 'level', 'attack', 'rarity']), cmp: int(0, 2), value: int(0, 8) }));
    const unit = next() < 0.85 ? 0 : pick([1, 2]);
    return { source: int(0, NODES - 1), stat: int(0, STATS.length - 1), op, reach: pick([0, 0, 1, 2]), value, filters, unit, count: unit ? int(1, 30) : 0 };
  };
  const world = new World();
  const steps: Step[] = [];
  const want = new Map<number, number[]>();
  const push = (edits: Edit[], read: boolean): void => {
    for (const e of edits) world.apply(e);
    if (read) want.set(steps.length, world.totals());
    steps.push({ edits, read });
  };
  const tree: Edit[] = [{ op: 'attach', node: 0, parent: -1, row: rowOf[0]! }, { op: 'attach', node: 1, parent: -1, row: rowOf[1]! }];
  for (let n = 2; n < NODES; n++) tree.push({ op: 'attach', node: n, parent: int(0, n - 1), row: rowOf[n]! });
  push(tree, false);
  for (let k = 0; k < ROWS / ADDS_A_STEP; k++) push(Array.from({ length: ADDS_A_STEP }, () => ({ op: 'add' as const, row: row() })), false);
  for (let j = 0; j < MEASURED; j++) {
    const n = int(2, NODES - 1);
    const parents = Array.from({ length: NODES }, (_, p) => p).filter((p) => !world.chain(p).includes(n) && p !== world.parent[n]);
    push([
      { op: 'tick', boundary: 1 },
      { op: 'attach', node: n, parent: pick(parents), row: rowOf[n]! },
      { op: 'add', row: { source: int(0, NODES - 1), stat: j % STATS.length, op: 0, reach: 2, value: 1 + (j % 5), filters: [], unit: 2, count: 1 } },
    ], true);
  }
  return { steps, want };
}

const words = (...xs: number[]): Buffer => { const b = Buffer.alloc(4 * xs.length); xs.forEach((v, i) => b.writeInt32LE(v | 0, 4 * i)); return b; };
function rowBytes(r: Row): Buffer {
  const b = Buffer.alloc(104);
  [r.source, r.stat, r.op, r.reach].forEach((v, i) => b.writeInt32LE(v, 4 * i));
  b.writeBigInt64LE(BigInt(r.value), 16);
  b.writeInt32LE(r.unit, 24);
  b.writeInt32LE(r.count, 28);
  b.writeInt32LE(r.filters.length, 32);
  r.filters.forEach((f, i) => {
    b.writeUInt32LE(fnv1a(f.column), 40 + 16 * i);
    b.writeInt32LE(f.cmp, 44 + 16 * i);
    b.writeBigInt64LE(BigInt(f.value), 48 + 16 * i);
  });
  return b;
}
function scriptBytes(steps: Step[]): Buffer {
  const header = Buffer.alloc(128);
  header.writeUInt32LE(fnv1a(TABLE), 4);
  header.writeUInt32LE(fnv1a('id'), 8);
  header.writeUInt32LE(STATS.length, 12);
  STATS.forEach((s, i) => header.writeUInt32LE(fnv1a(s), 16 + 4 * i));
  const parts = [header];
  for (const step of steps) {
    for (const e of step.edits) {
      if (e.op === 'attach') parts.push(words(1, e.node, e.parent, fnv1a(e.row)));
      else if (e.op === 'add') parts.push(words(3), rowBytes(e.row));
      else parts.push(words(5, e.boundary));
    }
    if (step.read) parts.push(words(6, 0, NODES));
    parts.push(words(0));
  }
  parts.push(words(7));
  return Buffer.concat(parts);
}

function driverOf(m: Mods): string {
  const edits = m.fixtures.map((f) => decoded(m, f, `${IFACE}'s fixture ${f}`)).find((f) => f['name'] === 'edits');
  expect(edits, `${IFACE} ships the fixture edits, whose driver plays a script of the interface's calls`).toBeDefined();
  const program = str(obj(obj(edits!['item'], 'edits: item')['params'], 'edits: item.params')['program'], 'edits: item.params.program');
  expect(m.assets[program], `first_party's assets hold the edits fixture's driver ${program}`).toBeDefined();
  return program;
}

function piece(m: Mods, driver: string, script: Buffer, catalog: Buffer): JsonObject {
  const assets: Record<string, string> = {
    [driver]: m.assets[driver]!, [m.ref.asset]: m.assets[m.ref.asset]!,
    [sha256(script)]: script.toString('base64'), [sha256(catalog)]: catalog.toString('base64'),
  };
  return {
    seed: 953, class: CLASS, assets,
    items: {
      [ITEM]: {
        kind: 'logic@1',
        params: {
          program: driver, writes: { totals: { type: 'f64', count: READS } }, assets: [sha256(script), sha256(catalog)],
          links: [{ name: m.ref.name, asset: m.ref.asset }], budget: { fuel: FUEL_CAP },
        },
      },
    },
  };
}

interface Bench {
  fingerprint(): Record<string, unknown>;
  judgeLimit(input: { limit: number; runs: number[]; fingerprint: Record<string, unknown>; loads: { start: number; end: number }[] }): { status: string; reason?: string };
}

describe(`${ID} 2,000 total reads a step over a 500-node tree, under the step ceiling`, () => {
  it(`${ID} 2,000 total reads a step over a 500-node tree stay under the casual class's step ceiling (the ${CLASS} class's at ${RATE} Hz, the 4 ms classes' one ceiling), measured in the scheduled budget window on a reference Mac; unmeasured it is never PASS`, async () => {
    const table = stepTable();
    const ceiling = { app: ceilingOf(table, RATE, CLASS, 'app'), web: ceilingOf(table, RATE, CLASS, 'web') };
    expect([ceiling.app > 0, ceiling.web > 0], `deep_kinds' ${CLASS} ceilings at ${RATE} Hz are fuel a step may spend: ${show(ceiling)}`).toEqual([true, true]);
    expect([ceiling.app <= FUEL_CAP, ceiling.web <= FUEL_CAP], `deep_kinds' ${CLASS} ceilings at ${RATE} Hz, app ${ceiling.app} and web ${ceiling.web}, are never above the fuel budget's cap of ${FUEL_CAP}`).toEqual([true, true]);

    const m = firstParty();
    const driver = driverOf(m);
    const { steps, want } = plan();
    expect([steps.length, want.size, [...want.values()].every((t) => t.length === READS)], `${STEPS} steps, the last ${MEASURED} each reading ${READS} totals: ${NODES} nodes × ${STATS.length} stats`).toEqual([STEPS, MEASURED, true]);
    const p = piece(m, driver, scriptBytes(steps), catalogBytes());
    const [baked, judged] = onMac([
      { call: 'bake', piece: p, track: [], steps: STEPS, arrays: [`${ITEM}.totals`] },
      { call: 'budget', piece: p, track: [], steps: STEPS, fuel_share: 1, on: ['app', 'web'] },
    ]);
    const bake = bakeOf(baked!, `the ${NODES}-node tree's bake`);
    expect(bake.traps, `the ${NODES}-node tree's bake traps nothing`).toEqual([]);

    const misses: string[] = [];
    for (const [k, totals] of want) {
      const got = bake.steps.find((s) => s.step === k)?.arrays[`${ITEM}.totals`];
      if (!got || got.length !== READS) { misses.push(`step ${k}: ${got ? got.length : 'no'} totals, not ${READS}`); continue; }
      for (let r = 0; r < READS && misses.length < 12; r++) {
        if (got[r] !== totals[r]) misses.push(`step ${k}: node ${Math.floor(r / STATS.length)}'s ${STATS[r % STATS.length]} reads ${show(got[r])}, the recompute from the whole tree gives ${totals[r]}`);
      }
    }
    expect(misses, `every one of the ${READS} reads a step is the total a recompute from the whole tree gives`).toEqual([]);

    const budget = budgetOf(judged!, `logic.budget on the ${NODES}-node tree`);
    const report = isObject(budget.raw['report']) ? budget.raw['report'] : {};
    expect([report['class'], budget.items[ITEM]?.pipelined, budget.items[ITEM]?.ceiling], `logic.budget holds the ${RATE} Hz item, not pipelined, to the ${CLASS} class's step ceiling on each host`).toEqual([CLASS, false, ceiling]);
    expect(budget.failures.map((f) => f.raw), `logic.budget on [app, web] fails no step of the ${NODES}-node tree`).toEqual([]);
    expect([budget.verdict === 'PASS' || budget.verdict === 'BLOCKED', budget.blocked.filter((b) => b.host !== 'web')], `logic.budget reads PASS, or BLOCKED on the web player's timed run alone: ${budget.verdict}, ${show(budget.blocked as never)}`).toEqual([true, []]);

    const fuel = fuelOf(bake, ITEM);
    expect([...fuel.keys()].sort((a, b) => a - b), `the bake holds the fuel of each of its ${STEPS} steps`).toEqual(Array.from({ length: STEPS }, (_, k) => k));
    const over = [...fuel].filter(([, f]) => !(f >= 0 && f <= ceiling.app && f <= ceiling.web)).map(([k, f]) => `step ${k}: ${f}`);
    expect(over, `every step's fuel is at or under the app ceiling ${ceiling.app} and the web ceiling ${ceiling.web}`).toEqual([]);
    const reads = [...want.keys()].map((k) => fuel.get(k)!);
    expect(reads.every((f) => f > 0), 'every step of 2,000 reads spends fuel').toBe(true);
    console.log(`${ID} ${NODES}-node tree, ${READS} total reads a step: most fuel a read step ${Math.max(...reads)}, a step ${Math.max(...fuel.values())}; ${CLASS} ceilings at ${RATE} Hz app ${ceiling.app}, web ${ceiling.web}; logic.budget ${budget.verdict}`);

    const budgets = JSON.parse(budgetsText(join(REPO, 'benchmarks', 'budgets.json'))) as JsonObject;
    const tasks = arr(budgets['tasks'], 'benchmarks/budgets.json: tasks').filter(isObject).filter((t) => Array.isArray(t['criteria']) && t['criteria'].includes(ID));
    expect(tasks.map((t) => t['id']).length, `a task of benchmarks/budgets.json names ${ID} in its criteria, so the scheduled budget window measures it against the merge base`).toBeGreaterThan(0);

    const bench = (await import(join(REPO, 'scripts', 'benchmark.mjs'))) as Bench;
    const machine = bench.fingerprint();
    const loads = Array.from({ length: 5 }, () => ({ start: loadavg()[0]!, end: loadavg()[0]! }));
    const gate = bench.judgeLimit({ limit: 1, runs: [0, 0, 0, 0, 0], fingerprint: machine, loads });
    if (gate.status !== 'PASS') throw Error(`INCONCLUSIVE: the step ceiling is judged only on a reference Mac at rest, as the budget window runs: ${gate.reason ?? gate.status} (${show(machine as never)})`);
  // deadline: bounds a first cargo build of deep-logic and deep-show, deep_kinds and two deep-logic runs; the test ends when they answer
  }, DEADLINE_MS);
});
