import { spawn, spawnSync, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect } from 'vitest';

export type Json = null | boolean | number | string | Json[] | { [key: string]: Json };
export type JsonObject = { [key: string]: Json };

const HERE = dirname(fileURLToPath(import.meta.url));
export const REPO = join(HERE, '..', '..', '..');
export const CRITERION = '#953.7fa9a285';
export const INTERFACE = 'mods.lib@1';
export const CLASS = 'figure';
export const RATE = 60;
export const BUILD_LIMIT_MS = 90 * 60_000;
export const TEST_LIMIT_MS = 40 * 60_000;
const RUN_LIMIT_MS = 15 * 60_000;

export const isObject = (v: unknown): v is JsonObject => typeof v === 'object' && v !== null && !Array.isArray(v);
export const brief = (v: unknown, n = 600): string => (JSON.stringify(v) ?? String(v)).slice(0, n);
export function obj(v: unknown, what: string): JsonObject {
  expect(isObject(v), `${what} is a JSON object, got ${brief(v)}`).toBe(true);
  return v as JsonObject;
}
export function arr(v: unknown, what: string): Json[] {
  expect(Array.isArray(v), `${what} is a list, got ${brief(v)}`).toBe(true);
  return v as Json[];
}
export function num(v: unknown, what: string): number {
  expect(typeof v === 'number' && Number.isFinite(v), `${what} is a number, got ${brief(v)}`).toBe(true);
  return v as number;
}
export function int(v: unknown, what: string): number {
  expect(Number.isSafeInteger(v), `${what} is a whole number, got ${brief(v)}`).toBe(true);
  return v as number;
}
export function str(v: unknown, what: string): string {
  expect(typeof v, `${what} is a string, got ${brief(v)}`).toBe('string');
  return v as string;
}

const TARGET = process.env['CARGO_TARGET_DIR'] ? resolve(REPO, process.env['CARGO_TARGET_DIR']) : join(REPO, 'target');
const RUSTUP_BINS = ['/opt/homebrew/opt/rustup/bin', join(process.env['HOME'] ?? '', '.cargo', 'bin')].filter((d) => existsSync(d));
const BUILD = ['build', '--locked', '--release', '--bin', 'deep-logic', '--bin', 'deep-show'];
let built: string | undefined;
export function binaries(): { logic: string; show: string } {
  if (built === undefined) {
    const env = { ...process.env, ...(RUSTUP_BINS.length ? { PATH: `${RUSTUP_BINS.join(':')}:${process.env['PATH'] ?? ''}` } : {}) };
    const run = spawnSync('cargo', BUILD, { cwd: REPO, env, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, timeout: BUILD_LIMIT_MS, killSignal: 'SIGKILL' }); // deadline: a cold release build of deep-logic and deep-show
    built = run.error ? `cargo ${BUILD.join(' ')} could not finish: ${run.error.message}` : run.status !== 0 ? `cargo ${BUILD.join(' ')} failed:\n${(run.stderr ?? '').slice(-4000)}` : '';
  }
  expect(built, `deep-logic and deep-show build as the app ships them (cargo ${BUILD.join(' ')})`).toBe('');
  return { logic: join(TARGET, 'release', 'deep-logic'), show: join(TARGET, 'release', 'deep-show') };
}

function answers(bin: string, args: string[], lines: JsonObject[], what: string): JsonObject[] {
  const input = `${lines.map((l) => JSON.stringify(l)).join('\n')}\n`;
  const ran = spawnSync(bin, args, { cwd: REPO, input, encoding: 'utf8', maxBuffer: 1024 * 1024 * 1024, timeout: RUN_LIMIT_MS, killSignal: 'SIGKILL' }); // deadline: one bake of a few steps or one deep_kinds lookup
  expect(ran.error?.message, `${what} ran to its end`).toBeUndefined();
  expect(ran.status, `${what} exits 0; stderr: ${(ran.stderr ?? '').slice(-1500)}`).toBe(0);
  const out = (ran.stdout ?? '').split('\n').filter((l) => l !== '').map((l): unknown => {
    try { return JSON.parse(l); } catch { return l; }
  });
  expect(out.length, `${what} answers each line once: ${(ran.stdout ?? '').slice(0, 600)}`).toBe(lines.length);
  return out.map((r, i) => obj(r, `${what}: reply ${i}`));
}
export const logicAnswers = (calls: JsonObject[]): JsonObject[] => answers(binaries().logic, [], calls, 'deep-logic');

export type CeilingTable = Record<string, Record<string, Record<string, unknown>>>;
export function stepCeilings(): CeilingTable {
  const evidence = mkdtempSync(join(tmpdir(), 'deep-953-redraft-evidence-'));
  try {
    const line: JsonObject = {
      evidence,
      sessions: { 'sess-953': { thread: 'thread-953', name: 'step ceilings', process: { pid: 9530, start: 1000 } } },
      processes: [{ pid: 1, ppid: 0, start: 0 }],
      panels: { p1: { rect: [0, 0, 800, 600] } },
      docs: { '01JB87D0000000000000000953': { panel: 'p1' } },
      calls: [{ call: 'deep_kinds', op: 'step_ceilings' }],
    };
    const [out] = answers(binaries().show, ['run'], [line], 'deep-show run');
    expect(out!['ok'], `deep-show run took the scenario: ${brief(out)}`).toBe(true);
    const replies = arr(out!['replies'], 'deep-show run.replies');
    expect(replies.length, 'deep-show run answers the one deep_kinds call').toBe(1);
    const reply = obj(replies[0], 'deep_kinds op step_ceilings');
    return obj(reply['step_ceilings'], 'deep_kinds op step_ceilings.step_ceilings') as unknown as CeilingTable;
  } finally {
    rmSync(evidence, { recursive: true, force: true });
  }
}

export interface Live { call: (c: JsonObject) => Promise<JsonObject>; stop: () => void }
export function live(): Live {
  const child: ChildProcessWithoutNullStreams = spawn(binaries().logic, [], { cwd: REPO, stdio: ['pipe', 'pipe', 'pipe'] });
  let buffer = '';
  let stderr = '';
  const waiting: ((line: string) => void)[] = [];
  child.stdout.setEncoding('utf8');
  child.stdout.on('data', (d: string) => {
    buffer += d;
    let nl: number;
    while ((nl = buffer.indexOf('\n')) >= 0) {
      const line = buffer.slice(0, nl);
      buffer = buffer.slice(nl + 1);
      waiting.shift()?.(line);
    }
  });
  child.stderr.setEncoding('utf8');
  child.stderr.on('data', (d: string) => { stderr += d; });
  child.stdin.on('error', () => {});
  if (child.pid === undefined) throw Error('deep-logic did not start');
  const pid = child.pid;
  const exited = new Promise<string>((res) => child.once('exit', () => res(JSON.stringify({ ok: false, code: 'exited', stderr: stderr.slice(-1500) }))));
  return {
    call: async (c) => {
      const got = new Promise<string>((res) => waiting.push(res));
      child.stdin.write(`${JSON.stringify(c)}\n`);
      const text = await Promise.race([got, exited]);
      let parsed: unknown;
      try { parsed = JSON.parse(text); } catch { parsed = text; }
      return obj(parsed, `deep-logic's reply to ${brief(c, 120)}`);
    },
    stop: () => {
      if (child.exitCode === null && child.signalCode === null) {
        try { process.kill(pid, 'SIGKILL'); } catch {}
      }
    },
  };
}

export const fnv1a = (text: string): number => {
  let h = 0x811c9dc5;
  for (const b of Buffer.from(text, 'utf8')) h = Math.imul(h ^ b, 0x01000193) >>> 0;
  return h;
};

export interface Table { hash: number; ids: number[]; columns: Map<number, number[]> }
export function tableOf(b: Buffer): Table {
  expect(b.subarray(0, 4).toString('latin1'), 'the catalog table opens with TBLE (table.layout@1)').toBe('TBLE');
  const rows = b.readUInt32LE(24);
  const cols = b.readUInt32LE(28);
  const columns = new Map<number, number[]>();
  for (let j = 0; j < cols; j++) {
    const at = b.readUInt32LE(40 + 16 * j);
    columns.set(b.readUInt32LE(32 + 16 * j), Array.from({ length: rows }, (_, k) => b.readInt32LE(at + 4 * k)));
  }
  const ids = columns.get(fnv1a('id'));
  expect(ids?.length, 'the catalog table has its ID column, one value a row').toBe(rows);
  expect(rows, 'the catalog table has at least two rows').toBeGreaterThanOrEqual(2);
  return { hash: b.readUInt32LE(20), ids: ids!.map((v) => v >>> 0), columns };
}

export interface Mods { ref: { name: string; asset: string }; driver: string; catalog: string; table: Table; assets: Record<string, string> }
export function modsLibrary(): Mods {
  const [reply] = logicAnswers([{ call: 'first_party' }]);
  expect(reply!['ok'], `first_party lists the build's first-party packs: ${brief(reply)}`).toBe(true);
  const assets = Object.fromEntries(Object.entries(obj(reply!['assets'], 'first_party.assets')).map(([k, v]) => [k, str(v, `first_party.assets.${k}`)]));
  const bytes = (sha: string): Buffer => {
    expect(assets[sha], `first_party carries the asset ${sha}`).toBeDefined();
    return Buffer.from(assets[sha]!, 'base64');
  };
  const packs = arr(reply!['packs'], 'first_party.packs').map((p, i) => obj(p, `first_party.packs[${i}]`));
  const pack = packs.find((p) => isObject(p['interfaces']) && isObject(p['interfaces'][INTERFACE]));
  expect(pack, `a first-party pack declares ${INTERFACE} (packs: ${packs.map((p) => `${String(p['name'])}@${String(p['version'])}`).join(', ')})`).toBeDefined();
  const libs = Object.entries(obj(pack!['libs'], `${String(pack!['name'])}.libs`))
    .filter(([, e]) => isObject(e) && Array.isArray(e['implements']) && e['implements'].includes(INTERFACE));
  expect(libs.length, `the pack carries one reference library implementing ${INTERFACE}`).toBe(1);
  const [name, entry] = libs[0]!;
  const lib = obj(entry, name);
  const asset = str(lib['asset'], `${name}.asset`);
  const fixtures = arr(lib['fixtures'], `${name}.fixtures`).map((f, i) => str(f, `${name}.fixtures[${i}]`));
  expect(fixtures.length, `${name} ships a fixture of its own`).toBeGreaterThan(0);
  const fixture = obj(JSON.parse(bytes(fixtures[0]!).toString('utf8')), `${name}'s own fixture`);
  const params = obj(obj(fixture['item'], 'its item')['params'], 'its item params');
  const links = arr(params['links'], 'its item links').map((l, i) => obj(l, `link ${i}`));
  expect(links.map((l) => [l['name'], l['asset']]), `${name}'s own fixture links it by its own name`).toEqual([[name, asset]]);
  const carried = arr(params['assets'], 'its item assets').map((a, i) => str(a, `asset ${i}`));
  const catalog = carried.find((sha) => bytes(sha).subarray(0, 4).toString('latin1') === 'TBLE');
  expect(catalog, `${name}'s own fixture carries a catalog table in table.layout@1`).toBeDefined();
  const driver = str(params['program'], 'its item program');
  bytes(driver);
  bytes(asset);
  return { ref: { name, asset }, driver, catalog: catalog!, table: tableOf(bytes(catalog!)), assets };
}

export const NODES = 500;
export const ROWS = 2_000;
export const STATS = ['attack', 'defense', 'level', 'morale'] as const;
export const READS = NODES * STATS.length;
export const SETUP = 21;
const OP = { add: 0, percent: 1, set: 2, cap: 3 } as const;
const REACH = { down: 0, side: 1, all: 2 } as const;
const CMP = { eq: 0, ge: 1, le: 2 } as const;

export interface Filter { column: number; cmp: number; value: number }
export interface Row { source: number; stat: number; op: number; reach: number; value: number; filters: Filter[] }
export type Edit = { op: 'attach'; node: number; parent: number; row: number } | { op: 'add'; row: Row };

export class Tree {
  parent: number[] = [];
  rowOf: number[] = [];
  rows: Row[] = [];
  constructor(private readonly table: Table) {}
  apply(e: Edit): void {
    if (e.op === 'attach') {
      this.parent[e.node] = e.parent;
      this.rowOf[e.node] = e.row;
    } else {
      this.rows.push(e.row);
    }
  }
  chain(n: number): number[] {
    const out = [n];
    for (let p = this.parent[n] ?? -1; p >= 0; p = this.parent[p] ?? -1) out.push(p);
    return out;
  }
  cell(n: number, column: number): number | null {
    const values = this.table.columns.get(column);
    const row = this.rowOf[n];
    return values && row !== undefined ? values[row]! : null;
  }
  totals(nodes: number): number[] {
    const chains = Array.from({ length: nodes }, (_, n) => this.chain(n));
    const out: number[] = [];
    for (let n = 0; n < nodes; n++) {
      const chain = chains[n]!;
      const side = chain[chain.length - 1]!;
      const add = STATS.map(() => 0);
      const pct = STATS.map(() => 0);
      const set: ({ source: number; id: number; value: number } | null)[] = STATS.map(() => null);
      const cap: (number | null)[] = STATS.map(() => null);
      this.rows.forEach((r, id) => {
        const reaches = r.reach === REACH.down ? chain.indexOf(r.source) > 0
          : r.reach === REACH.side ? n !== side && chains[r.source]![chains[r.source]!.length - 1] === side : true;
        if (!reaches) return;
        for (const f of r.filters) {
          const v = this.cell(n, f.column);
          if (v === null || (f.cmp === CMP.eq ? v !== f.value : f.cmp === CMP.ge ? v < f.value : v > f.value)) return;
        }
        if (r.op === OP.add) add[r.stat] = add[r.stat]! + r.value;
        else if (r.op === OP.percent) pct[r.stat] = pct[r.stat]! + r.value;
        else if (r.op === OP.set) {
          const s = set[r.stat];
          if (!s || r.source > s.source || (r.source === s.source && id > s.id)) set[r.stat] = { source: r.source, id, value: r.value };
        } else if (cap[r.stat] === null || r.value < cap[r.stat]!) cap[r.stat] = r.value;
      });
      STATS.forEach((stat, s) => {
        const base = this.cell(n, fnv1a(stat)) ?? 0;
        let x = set[s] ? set[s]!.value * 100 : (base + add[s]!) * (100 + pct[s]!);
        if (cap[s] !== null && cap[s]! * 100 < x) x = cap[s]! * 100;
        out.push(Math.trunc(x / 100));
      });
    }
    return out;
  }
}

function random(seed: number): { int: (lo: number, hi: number) => number; pick: <T>(xs: readonly T[]) => T; chance: (p: number) => boolean } {
  let x = seed >>> 0;
  const next = (): number => { x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0; return x / 4294967296; };
  const int = (lo: number, hi: number): number => lo + Math.floor(next() * (hi - lo + 1));
  return { int, pick: (xs) => xs[Math.floor(next() * xs.length)]!, chance: (p) => next() < p };
}

export interface Scene { steps: Edit[][]; table: Table }
export function scene(table: Table, steps: number): Scene {
  const r = random(953);
  const tree = new Tree(table);
  const rowCount = table.ids.length;
  const out: Edit[][] = [];
  const step0: Edit[] = [{ op: 'attach', node: 0, parent: -1, row: 0 }, { op: 'attach', node: 1, parent: -1, row: 1 }];
  for (let n = 2; n < NODES; n++) step0.push({ op: 'attach', node: n, parent: r.int(0, n - 1), row: r.int(0, rowCount - 1) });
  out.push(step0);
  const filterColumns = ['kind', 'level', 'attack'].map(fnv1a);
  const row = (): Row => {
    const op = r.pick([OP.add, OP.add, OP.add, OP.add, OP.percent, OP.percent, OP.set, OP.cap, OP.cap, OP.cap]);
    const value = op === OP.add ? r.int(-9, 9) : op === OP.percent ? r.int(-40, 80) : op === OP.set ? r.int(-5, 30) : r.int(0, 25);
    const filters = r.chance(0.6) ? [] : [{ column: r.pick(filterColumns), cmp: r.int(0, 2), value: r.int(0, 8) }];
    return { source: r.int(0, NODES - 1), stat: r.int(0, STATS.length - 1), op, reach: r.pick([REACH.down, REACH.down, REACH.down, REACH.side, REACH.all]), value, filters };
  };
  for (let k = 1; k < SETUP; k++) out.push(Array.from({ length: ROWS / (SETUP - 1) }, (): Edit => ({ op: 'add', row: row() })));
  for (const step of out) for (const e of step) tree.apply(e);
  for (let k = 0; out.length < steps; k++) {
    let e: Edit;
    if (k % 8 === 1) {
      e = { op: 'add', row: { source: r.int(0, NODES - 1), stat: r.int(0, STATS.length - 1), op: OP.add, reach: REACH.all, value: (k >> 3) % 2 ? 1 : -1, filters: [] } };
    } else {
      const node = 2 + (k % 40);
      const parents = Array.from({ length: NODES }, (_, p) => p).filter((p) => p !== tree.parent[node] && !tree.chain(p).includes(node));
      e = { op: 'attach', node, parent: r.pick(parents), row: tree.rowOf[node]! };
    }
    tree.apply(e);
    out.push([e]);
  }
  return { steps: out, table };
}

const words = (...xs: number[]): Buffer => {
  const b = Buffer.alloc(4 * xs.length);
  xs.forEach((x, i) => b.writeInt32LE(x | 0, 4 * i));
  return b;
};
function rowBytes(r: Row): Buffer {
  const b = Buffer.alloc(104);
  [r.source, r.stat, r.op, r.reach].forEach((x, i) => b.writeInt32LE(x, 4 * i));
  b.writeBigInt64LE(BigInt(r.value), 16);
  b.writeInt32LE(r.filters.length, 32);
  r.filters.forEach((f, i) => {
    b.writeUInt32LE(f.column, 40 + 16 * i);
    b.writeInt32LE(f.cmp, 44 + 16 * i);
    b.writeBigInt64LE(BigInt(f.value), 48 + 16 * i);
  });
  return b;
}
export function scriptBytes(s: Scene): Buffer {
  const header = Buffer.alloc(128);
  header.writeUInt32LE(s.table.hash, 4);
  header.writeUInt32LE(fnv1a('id'), 8);
  header.writeUInt32LE(STATS.length, 12);
  STATS.forEach((stat, i) => header.writeUInt32LE(fnv1a(stat), 16 + 4 * i));
  const parts: Buffer[] = [header];
  for (const step of s.steps) {
    for (const e of step) {
      if (e.op === 'attach') parts.push(words(1, e.node, e.parent, s.table.ids[e.row]!));
      else parts.push(words(3), rowBytes(e.row));
    }
    parts.push(words(6, 0, NODES), words(0));
  }
  parts.push(words(7));
  return Buffer.concat(parts);
}

export function pieceOf(mods: Mods, s: Scene, cls: string, fuel: number): JsonObject {
  const script = scriptBytes(s);
  const scriptSha = createHash('sha256').update(script).digest('hex');
  const assets: Record<string, string> = {
    [mods.driver]: mods.assets[mods.driver]!,
    [mods.ref.asset]: mods.assets[mods.ref.asset]!,
    [mods.catalog]: mods.assets[mods.catalog]!,
    [scriptSha]: script.toString('base64'),
  };
  return {
    seed: 953,
    class: cls,
    items: {
      mods: {
        kind: 'logic@1',
        params: { program: mods.driver, budget: { fuel }, writes: { totals: { type: 'f64', count: READS } }, assets: [scriptSha, mods.catalog], links: [{ name: mods.ref.name, asset: mods.ref.asset }] },
      },
    },
    assets,
  };
}

export const median = (xs: readonly number[]): number => {
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
};
