import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, expect } from 'vitest';
import {
  REPO, arr, isObject, layoutFor, logicBin, obj, replies, sha256, show, start, str, type JsonObject, type JsonValue, type Layout, type Program,
} from '../190/helpers.ts';
import { assemble } from '../416/interfaces/wat.ts';
import { LOOK, columnValues, encodeRgbaPng, item, render, seeded } from '../467/helpers.ts';
import { doc } from '../536/helpers.ts';

export { REPO, type JsonObject, type JsonValue };

export const AC = {
  1: '#934.1989be19',
  2: '#934.7ff981be',
  3: '#934.89646ef2',
  4: '#934.5b086e09',
  5: '#934.c015666a',
} as const;
export const IFACE = 'tiles.lib@1';
export const SEED = 934;
const FUEL = 10_000_000;
export const STEPS = 600;
export const EVERY = 60;
export const AFTER_EDITS = Array.from({ length: STEPS / EVERY }, (_, i) => (i + 1) * EVERY);

export type Rules = 'sides' | 'corners_and_sides' | 'edges_6';
export interface Tile { tile: number; terrain: string; labels: string[] }
export interface Grid {
  name: string; shape: 'square' | 'hex'; cols: number; rows: number; rules: Rules; terrains: string[]; precedence?: string[];
  tiles: Tile[]; initial: number[];
}
export type Steps = number[][];

const PIXEL_RULES = (JSON.parse(readFileSync(join(REPO, 'packs', 'pixel-1.0.0', 'pack.json'), 'utf8')) as { rules: Record<string, number[]> }).rules;
const LABEL_COUNT = { sides: 4, corners_and_sides: 8 } as const;
const TERRAINS = ['water', 'sand', 'grass'];
const HEX = { orient: 'pointy', offset: 'odd' } as const;

function squareTiles(rules: 'sides' | 'corners_and_sides', terrains: string[], variants: number): Tile[] {
  const n = LABEL_COUNT[rules];
  const masks = PIXEL_RULES[rules]!.filter((m) => m !== 0);
  const out: Tile[] = [];
  for (const a of terrains) {
    for (let v = 0; v < (a === 'grass' ? variants : 1); v++) out.push({ tile: out.length, terrain: a, labels: Array(n).fill(a) as string[] });
    for (const b of terrains) {
      if (b === a) continue;
      for (const m of masks) out.push({ tile: out.length, terrain: a, labels: Array.from({ length: n }, (_, i) => ((m >> i) & 1 ? b : a)) });
    }
  }
  return out;
}

function hexTiles(precedence: string[], variants: number): Tile[] {
  const out: Tile[] = [];
  precedence.forEach((own, rank) => {
    const options = [own, ...precedence.slice(0, rank)];
    for (let code = 0; code < options.length ** 6; code++) {
      const labels = Array.from({ length: 6 }, (_, i) => options[Math.floor(code / options.length ** i) % options.length]!);
      const copies = code === 0 && own === 'grass' ? variants : 1;
      for (let v = 0; v < copies; v++) out.push({ tile: out.length, terrain: own, labels });
    }
  });
  return out;
}

export const plainTile = (tiles: Tile[], terrain: string): number[] =>
  tiles.filter((t) => t.terrain === terrain && t.labels.every((l) => l === terrain)).map((t) => t.tile);
export const tileWith = (tiles: Tile[], terrain: string, labels: string[]): number => {
  const found = tiles.filter((t) => t.terrain === terrain && t.labels.join() === labels.join());
  expect(found.length, `one tile of ${terrain} has the labels [${labels.join(', ')}]`).toBe(1);
  return found[0]!.tile;
};

function bands(cols: number, rows: number, seed: number): number[] {
  const r = seeded(seed);
  const bumps = Array.from({ length: 14 }, () => ({ x: r() * cols, y: r() * rows, s: 4 + r() * (cols / 5), h: r() * 2 - 1 }));
  const value = Array.from({ length: cols * rows }, (_, i) => {
    const x = i % cols; const y = Math.floor(i / cols);
    return bumps.reduce((sum, b) => sum + b.h * Math.exp(-((x - b.x) ** 2 + (y - b.y) ** 2) / (b.s * b.s)), 0);
  });
  const sorted = [...value].sort((a, b) => a - b);
  const [low, high] = [sorted[Math.floor(value.length * 0.3)]!, sorted[Math.floor(value.length * 0.55)]!];
  return value.map((v) => (v < low ? 0 : v < high ? 1 : 2));
}

export const C2_CELL: [number, number] = [10, 20];
export const HEX_CELL: [number, number] = [10, 11];

export function squareGrid(rules: 'sides' | 'corners_and_sides'): Grid {
  const cols = 64;
  const initial = bands(cols, cols, SEED);
  for (let y = C2_CELL[1] - 2; y <= C2_CELL[1] + 2; y++) for (let x = C2_CELL[0] - 2; x <= C2_CELL[0] + 2; x++) initial[y * cols + x] = 2;
  return { name: `square-${rules}`, shape: 'square', cols, rows: cols, rules, terrains: TERRAINS, tiles: squareTiles(rules, TERRAINS, 4), initial };
}
export function hexGrid(): Grid {
  const cols = 32;
  return { name: 'hex-edges_6', shape: 'hex', cols, rows: cols, rules: 'edges_6', terrains: TERRAINS, precedence: TERRAINS, tiles: hexTiles(TERRAINS, 4), initial: bands(cols, cols, SEED + 1) };
}
const DIAGONAL_TERRAINS = ['grass', 'water'];
export function fiveGrid(): Grid {
  return { name: 'grass-5', shape: 'square', cols: 5, rows: 5, rules: 'corners_and_sides', terrains: DIAGONAL_TERRAINS, tiles: squareTiles('corners_and_sides', DIAGONAL_TERRAINS, 1), initial: Array(25).fill(0) as number[] };
}

export const editValue = (cell: number, terrain: number): number => cell * 4 + terrain;
const cellOf = (value: number): number => value >> 2;

export function seededEdits(g: Grid, seed: number): Steps {
  const r = seeded(seed);
  const cells = Array.from({ length: g.cols * g.rows }, (_, i) => i);
  for (let i = cells.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [cells[i], cells[j]] = [cells[j]!, cells[i]!]; }
  const counts = [...Array(400).fill(2), ...Array(200).fill(1)] as number[];
  for (let i = counts.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [counts[i], counts[j]] = [counts[j]!, counts[i]!]; }
  let next = 0;
  return counts.map((m) => Array.from({ length: m }, () => {
    const cell = cells[next++]!;
    const others = [0, 1, 2].filter((t) => t !== g.initial[cell]);
    return editValue(cell, others[Math.floor(r() * others.length)]!);
  }));
}
export const reversed = (steps: Steps): Steps => [...steps].reverse().map((s) => [...s].reverse());

export function terrainAfter(g: Grid, steps: Steps, k: number): number[] {
  const t = [...g.initial];
  for (const s of steps.slice(0, k + 1)) for (const v of s) t[cellOf(v)] = v & 3;
  return t;
}

export function hexNeighbours(cx: number, cy: number): [number, number][] {
  const odd = cy % 2 === 1;
  const d = odd ? [[1, 0], [1, -1], [0, -1], [-1, 0], [0, 1], [1, 1]] : [[1, 0], [0, -1], [-1, -1], [-1, 0], [-1, 1], [0, 1]];
  return d.map(([dx, dy]) => [cx + dx!, cy + dy!]);
}

const WRITES_AT = 65_536;
const HEADER_AT = 131_072;
const CURSOR_AT = 196_608;
const END_AT = 196_612;
const LIST_AT = 196_624;
const ASSETS_AT = 262_144;
const PAGES = 64;

const writesOf = (n: number): JsonObject => ({ terrain: { type: 'i32', count: n }, tile: { type: 'i32', count: n }, flip: { type: 'i32', count: n } });
const probe = (): Program => assemble('tiles_layout_probe', `
(module
  (memory (export "memory") 4 4)
  (global (export "reads_at") i32 (i32.const 0))
  (global (export "writes_at") i32 (i32.const ${WRITES_AT}))
  (func (export "init") (param i64))
  (func (export "step") (param i64)))`);
const layouts = new Map<number, Layout>();
function writeAt(n: number, name: string): number {
  let l = layouts.get(n);
  if (!l) { l = layoutFor(probe(), writesOf(n) as never); layouts.set(n, l); }
  const e = l.entries.find((x) => x.region === 'writes' && x.name === name);
  expect(e, `the layout of ${n}-cell writes has ${name}`).toBeDefined();
  return WRITES_AT + e!.offset;
}

function driver(module: string, n: number): Program {
  const [terrain, tile, flip] = ['terrain', 'tile', 'flip'].map((a) => writeAt(n, a));
  return assemble(`tiles_driver_${module.replace(/[^a-z0-9]/gi, '_')}_${n}`, `
(module
  (import "env" "__linear_memory" (memory ${PAGES} ${PAGES}))
  (import "${module}" "fill" (func $fill (param i32)))
  (import "${module}" "retile" (func $retile (param i32 i32 i32)))
  (global (export "reads_at") i32 (i32.const 0))
  (global (export "writes_at") i32 (i32.const ${WRITES_AT}))
  (global (export "assets_at") i32 (i32.const ${ASSETS_AT}))
  (func (export "init") (param $seed i64) (local $s i32) (local $i i32) (local $n i32)
    (local.set $s (i32.add (i32.const ${ASSETS_AT + 4}) (i32.load (i32.const ${ASSETS_AT}))))
    (i32.store (i32.const ${END_AT}) (i32.add (i32.add (local.get $s) (i32.const 4)) (i32.load (local.get $s))))
    (local.set $s (i32.add (local.get $s) (i32.const 4)))
    (local.set $n (i32.load (local.get $s)))
    (block $done (loop $copy
      (br_if $done (i32.ge_u (local.get $i) (local.get $n)))
      (i32.store (i32.add (i32.const ${terrain}) (i32.shl (local.get $i) (i32.const 2)))
        (i32.load (i32.add (local.get $s) (i32.shl (i32.add (local.get $i) (i32.const 1)) (i32.const 2)))))
      (local.set $i (i32.add (local.get $i) (i32.const 1)))
      (br $copy)))
    (i32.store (i32.const ${CURSOR_AT}) (i32.add (local.get $s) (i32.shl (i32.add (local.get $n) (i32.const 1)) (i32.const 2))))
    (i32.store (i32.const ${HEADER_AT}) (i32.const ${ASSETS_AT + 4}))
    (i32.store (i32.const ${HEADER_AT + 4}) (i32.const ${terrain}))
    (i32.store (i32.const ${HEADER_AT + 8}) (i32.const ${tile}))
    (i32.store (i32.const ${HEADER_AT + 12}) (i32.const ${flip}))
    (call $fill (i32.const ${HEADER_AT})))
  (func (export "step") (param $k i64) (local $p i32) (local $m i32) (local $j i32) (local $v i32)
    (local.set $p (i32.load (i32.const ${CURSOR_AT})))
    (if (i32.ge_u (local.get $p) (i32.load (i32.const ${END_AT}))) (then (return)))
    (local.set $m (i32.load (local.get $p)))
    (local.set $p (i32.add (local.get $p) (i32.const 4)))
    (block $done (loop $edit
      (br_if $done (i32.ge_u (local.get $j) (local.get $m)))
      (local.set $v (i32.load (local.get $p)))
      (i32.store (i32.add (i32.const ${terrain}) (i32.shl (i32.shr_u (local.get $v) (i32.const 2)) (i32.const 2))) (i32.and (local.get $v) (i32.const 3)))
      (i32.store (i32.add (i32.const ${LIST_AT}) (i32.shl (local.get $j) (i32.const 2))) (i32.shr_u (local.get $v) (i32.const 2)))
      (local.set $p (i32.add (local.get $p) (i32.const 4)))
      (local.set $j (i32.add (local.get $j) (i32.const 1)))
      (br $edit)))
    (i32.store (i32.const ${CURSOR_AT}) (local.get $p))
    (if (i32.gt_u (local.get $m) (i32.const 0))
      (then (call $retile (i32.const ${HEADER_AT}) (i32.const ${LIST_AT}) (local.get $m))))))`, 'program');
}

function scriptBytes(g: Grid, steps: Steps): Buffer {
  const words = [g.cols * g.rows, ...g.initial, ...steps.flatMap((s) => [s.length, ...s])];
  const b = Buffer.alloc(words.length * 4);
  words.forEach((w, i) => b.writeInt32LE(w, i * 4));
  return b;
}

function declaration(g: Grid): JsonObject {
  const key = g.shape === 'hex' ? 'edges' : 'labels';
  return {
    grid: { shape: g.shape, size: [g.cols, g.rows], ...(g.shape === 'hex' ? { hex: { ...HEX } } : {}) },
    rules: g.rules, ...(g.precedence ? { precedence: g.precedence } : {}), seed: SEED, terrains: g.terrains,
    tiles: g.tiles.map((t) => ({ tile: t.tile, terrain: t.terrain, [key]: t.labels })),
  };
}

export type Assets = Record<string, string>;
const put = (assets: Assets, bytes: Buffer): string => { const s = sha256(bytes); assets[s] = bytes.toString('base64'); return s; };
export interface Link { name: string; module: string; asset: string; bytes: Buffer }

export function itemParams(g: Grid, steps: Steps, link: Link, every: number, assets: Assets): JsonObject {
  const program = driver(link.module, g.cols * g.rows);
  put(assets, program.bytes);
  put(assets, link.bytes);
  return {
    program: program.sha, writes: writesOf(g.cols * g.rows), budget: { fuel: FUEL }, checkpoint: { every },
    links: [{ name: link.name, asset: link.asset }], assets: [put(assets, scriptBytes(g, steps))], tiles: declaration(g),
  };
}

export interface Pack { name: string; version: string; libs: { label: string; bytes: Buffer; implements?: string[] }[] }
const OWN: Grid = { name: 'own', shape: 'square', cols: 3, rows: 3, rules: 'sides', terrains: ['grass'], tiles: [{ tile: 0, terrain: 'grass', labels: ['grass', 'grass', 'grass', 'grass'] }], initial: Array(9).fill(0) as number[] };
export function packJson(p: Pack, assets: Assets): JsonObject {
  const libs: JsonObject = {};
  for (const l of p.libs) {
    const asset = put(assets, l.bytes);
    const own = { name: l.label, module: `lib:${l.label.split('@')[0]}`, asset, bytes: l.bytes };
    const fixture = { item: { kind: 'logic@1', params: itemParams(OWN, [], own, 1, assets) }, track: [], steps: 1, expect: { arrays: { '0': { tile: Array(9).fill(0), flip: Array(9).fill(0) } } } };
    libs[l.label] = { asset, exports: ['fill', 'retile'], fixtures: [put(assets, Buffer.from(JSON.stringify(fixture)))], ...(l.implements ? { implements: l.implements } : {}) };
  }
  return { name: p.name, version: p.version, origin: 'installed', libs };
}

export function piece(items: Record<string, { g: Grid; steps: Steps; link: Link; every: number }>, packs: Pack[] = []): JsonObject {
  const assets: Assets = {};
  const its: JsonObject = {};
  for (const [id, x] of Object.entries(items)) its[id] = { kind: 'logic@1', params: itemParams(x.g, x.steps, x.link, x.every, assets) };
  const ps = packs.map((p) => packJson(p, assets));
  return { seed: SEED, ...(ps.length ? { packs: ps } : {}), items: its, assets };
}

export const run = (calls: JsonObject[]): JsonObject[] => replies(start(logicBin(), [], calls), calls, 'deep-logic');
export const bakeCall = (p: JsonObject, steps: number, seeks: number[] = []): JsonObject =>
  ({ call: 'bake', piece: p, track: [], steps, ...(seeks.length ? { seeks: seeks.map((to) => ({ to })) } : {}) });
export const judgeCall = (p: JsonObject, steps: number): JsonObject => ({ call: 'judge', piece: p, track: [], steps });
export const checkCall = (p: JsonObject): JsonObject => ({ call: 'check', piece: p });

export interface Tiles {
  assets: Assets;
  iface: { exports: JsonValue; fixtures: string[]; planted: string[]; rules: JsonObject; plants: Record<string, string> };
  ref: Link;
}
export const bytesOf = (assets: Assets, id: string): Buffer => {
  expect(typeof assets[id], `the first-party packs carry asset ${id}`).toBe('string');
  return Buffer.from(assets[id]!, 'base64');
};
let found: Tiles | undefined;
export function tilesPack(): Tiles {
  if (found) return found;
  const [reply] = run([{ call: 'first_party' }]);
  expect(reply!['ok'], `first_party answers: ${show(reply)}`).toBe(true);
  const packs = arr(reply!['packs'], 'first_party.packs').map((p, i) => obj(p, `first_party.packs[${i}]`));
  const p = packs.find((x) => x['name'] === 'tileslib' && typeof x['version'] === 'string' && /^1\.\d+\.\d+/.test(x['version']));
  expect(p, `a first-party pack tileslib@1 ships tiles.lib@1; the packs are ${packs.map((x) => `${x['name']}@${x['version']}`).join(', ')}`).toBeDefined();
  expect(p!['origin'], 'tileslib is first party').toBe('first_party');
  const i = obj(obj(p!['interfaces'], 'tileslib.interfaces')[IFACE], IFACE);
  const ids = (k: string): string[] => arr(i[k], `${IFACE}.${k}`).map((x, j) => str(x, `${IFACE}.${k}[${j}]`));
  const exports = arr(i['exports'], `${IFACE}.exports`).map((e) => obj(e, 'an export')).sort((a, b) => String(a['name']).localeCompare(String(b['name'])));
  expect(exports, 'tiles.lib@1 exports fill(t) and retile(t, cells, n), all i32, no results').toEqual([
    { name: 'fill', params: ['i32'], results: [] },
    { name: 'retile', params: ['i32', 'i32', 'i32'], results: [] },
  ]);
  const plants = obj(i['plants'], `${IFACE}.plants`);
  expect(Object.keys(plants).sort(), 'tiles.lib@1 names its three planted libraries').toEqual(['counter_variants', 'edited_cell_only', 'ignores_diagonals']);
  const planted = ids('planted');
  for (const [n, sha] of Object.entries(plants)) expect(planted, `plants.${n} is one of the interface's planted libraries`).toContain(sha);
  const libs = obj(p!['libs'], 'tileslib.libs');
  const refName = Object.keys(libs).find((n) => n.startsWith('tiles.masks@'));
  expect(refName, `tileslib carries the reference library tiles.masks; its libraries are ${Object.keys(libs).join(', ')}`).toBeDefined();
  const entry = obj(libs[refName!], refName!);
  expect(arr(entry['implements'] ?? [], `${refName}.implements`), `${refName} implements tiles.lib@1`).toContain(IFACE);
  const assets = Object.fromEntries(Object.entries(obj(reply!['assets'], 'first_party.assets')).map(([k, v]) => [k, str(v, k)]));
  const asset = str(entry['asset'], `${refName}.asset`);
  found = {
    assets,
    iface: { exports: i['exports']!, fixtures: ids('fixtures'), planted, rules: obj(i['rules'], `${IFACE}.rules`), plants: Object.fromEntries(Object.entries(plants).map(([k, v]) => [k, str(v, k)])) },
    ref: { name: refName!, module: `lib:${IFACE}`, asset, bytes: bytesOf(assets, asset) },
  };
  return found;
}

export type Plant = 'ignores_diagonals' | 'edited_cell_only' | 'counter_variants';
export function plantOf(name: Plant): { link: Link; pack: Pack } {
  const t = tilesPack();
  const sha = t.iface.plants[name]!;
  const bytes = bytesOf(t.assets, sha);
  const label = `tiles_${name}@1`;
  return { link: { name: label, module: `lib:tiles_${name}`, asset: sha, bytes }, pack: { name: 'tilesplants', version: '1.0.0', libs: [{ label, bytes }] } };
}
export function claiming(name: Plant): Pack {
  return { name: 'tilesclaims', version: '1.0.0', libs: [{ label: 'planted_tiles@1', bytes: plantOf(name).link.bytes, implements: [IFACE] }] };
}

export interface Baked { steps: Map<number, Record<string, JsonValue[]>>; hashes: Map<number, string>; checkpoints: Map<number, string>; ranges: JsonObject[]; seeks: JsonObject[] }
export function bakedOf(reply: JsonObject, id: string, what: string): Baked {
  expect(reply['ok'], `${what} bakes: ${show(reply)}`).toBe(true);
  expect(arr(reply['traps'] ?? [], `${what}.traps`), `${what} runs every step without a trap`).toEqual([]);
  const steps = new Map<number, Record<string, JsonValue[]>>();
  const hashes = new Map<number, string>();
  for (const s of arr(reply['steps'], `${what}.steps`).map((x) => obj(x, 'a step'))) {
    const k = s['step'] as number;
    const a = obj(s['arrays'], `${what} step ${k} arrays`);
    steps.set(k, Object.fromEntries(['terrain', 'tile', 'flip'].map((n) => [n, arr(a[`${id}.${n}`], `${what} step ${k}: ${id}.${n}`)])));
    hashes.set(k, String(obj(obj(s['items'], 'items')[id], `items.${id}`)['hash']));
  }
  const checkpoints = new Map(arr(obj(reply['checkpoints'], 'checkpoints')[id], `${what}.checkpoints.${id}`).map((c) => [obj(c, 'a checkpoint')['step'] as number, String(obj(c, 'a checkpoint')['deep_hash'])]));
  const ranges = arr(obj(reply['ranges'], `${what}.ranges`)[id] ?? [], `${what}.ranges.${id}`).map((r) => obj(r, 'a range'));
  const seeks = arr(reply['seeks'] ?? [], `${what}.seeks`).map((x) => obj(x, 'a seek'));
  return { steps, hashes, checkpoints, ranges, seeks };
}
export const arraysAt = (b: Baked, k: number, what: string): Record<string, JsonValue[]> => {
  const a = b.steps.get(k);
  expect(a, `${what} has step ${k}`).toBeDefined();
  return a!;
};

export interface Fail { checkpoint: number; step: number; cell: [number, number]; count: number; library: { tile: number; flip: number }; recipe: { tile: number; flip: number } }
export interface Agree { verdict: string; fails: Fail[]; checkpoints: number[] }
export function agreeOf(reply: JsonObject, id: string, what: string): Agree {
  expect(reply['ok'], `${what}: judge answers: ${show(reply)}`).toBe(true);
  const rules = obj(obj(obj(reply['items'], `${what}: items`)[id], `${what}: items.${id}`)['rules'], `${what}: items.${id}.rules`);
  const a = obj(rules['tiles.agree'], `${what}: tiles.agree`);
  return { verdict: str(a['verdict'], 'verdict'), fails: arr(a['fails'], 'fails') as unknown as Fail[], checkpoints: arr(a['checkpoints'], 'checkpoints') as number[] };
}

export const CELL_PX = 8;
const PER_ROW = 32;
const RGB: Record<string, [number, number, number]> = { water: [46, 112, 186], sand: [222, 196, 138], grass: [82, 154, 68] };
export function atlasPng(tiles: Tile[]): Buffer {
  const rows = Math.ceil(tiles.length / PER_ROW);
  return encodeRgbaPng(PER_ROW * CELL_PX, rows * CELL_PX, (px, py) => {
    const t = tiles[Math.floor(py / CELL_PX) * PER_ROW + Math.floor(px / CELL_PX)];
    if (!t) return [0, 0, 0, 0];
    const x = ((px % CELL_PX) + 0.5) / CELL_PX - 0.5; const y = ((py % CELL_PX) + 0.5) / CELL_PX - 0.5;
    const n = t.labels.length;
    const at = (i: number): number => (n === 6 ? -i * (Math.PI / 3) : -Math.PI / 2 + i * ((2 * Math.PI) / n));
    let c = RGB[t.terrain]!;
    if (Math.max(Math.abs(x), Math.abs(y)) > 0.3) {
      const angle = Math.atan2(y, x);
      t.labels.forEach((l, i) => {
        const d = Math.abs(Math.atan2(Math.sin(angle - at(i)), Math.cos(angle - at(i))));
        if (l !== t.terrain && d <= Math.PI / n) c = RGB[l]!;
      });
    }
    const variant = t.tile % 4;
    if (Math.abs(x - (variant - 1.5) / 5) < 0.07 && Math.abs(y) < 0.07) c = [c[0] * 0.7, c[1] * 0.7, c[2] * 0.7];
    return [Math.round(c[0]), Math.round(c[1]), Math.round(c[2]), 255];
  });
}

export function useStore(): (g: Grid) => { store: string; atlas: string } {
  const dirs: string[] = [];
  afterAll(() => { for (const d of dirs) rmSync(d, { recursive: true, force: true }); });
  return (g) => {
    const store = mkdtempSync(join(tmpdir(), 'deep-934-store-'));
    dirs.push(store);
    const png = atlasPng(g.tiles);
    const atlas = sha256(png);
    writeFileSync(join(store, atlas), png);
    return { store, atlas };
  };
}

function recipeDoc(g: Grid, terrain: number[], atlas: string): JsonObject {
  const cells = terrain.map((t, i) => [i % g.cols, Math.floor(i / g.cols), g.terrains[t]!]);
  const key = g.shape === 'hex' ? 'edges' : 'labels';
  const grid = g.shape === 'hex' ? { shape: 'hex', cell: [CELL_PX, CELL_PX], hex: { ...HEX } } : { shape: 'square', cell: [CELL_PX, CELL_PX] };
  const size: [number, number] = [(g.cols + 2) * CELL_PX, (g.rows + 2) * CELL_PX];
  return doc(`recipe-${g.name}`, size, [item('floor', 'tiles.terrain@1', 'a1', {
    atlas: { asset: atlas, cell: [CELL_PX, CELL_PX], padding: 1 }, grid, rules: g.rules, ...(g.precedence ? { precedence: g.precedence } : {}), seed: SEED,
    tiles: g.tiles.map((t) => ({ tile: t.tile, terrain: t.terrain, [key]: t.labels })), cells,
  }, { at: { pos: [CELL_PX, CELL_PX, 0] } })]);
}

export interface Expansion { tile: number[]; flip: number[] }
export function expand(bin: string, store: { store: string; atlas: string }, g: Grid, terrains: number[][]): Expansion[] {
  const answers = render(bin, 'check', terrains.map((t) => ({ doc: recipeDoc(g, t, store.atlas), look: LOOK, store: store.store })));
  return answers.map((a, n) => {
    expect(a['ok'], `the terrain recipe expands over terrain ${n} of ${g.name}: ${show(a['issues'] ?? a)}`).toBe(true);
    const sets: JsonObject[] = [];
    for (const e of arr(a['expansions'] ?? [], 'expansions')) if (isObject(e) && isObject(e['derived'])) for (const d of Object.values(e['derived'])) if (isObject(d)) sets.push(d);
    const lowered = isObject(a['lowered']) && isObject(a['lowered']['items']) ? a['lowered']['items'] : {};
    for (const d of Object.values(lowered)) if (isObject(d)) sets.push(d);
    const set = sets.find((d) => d['kind'] === 'marks@1' && isObject(d['params']) && isObject((d['params'] as JsonObject)['columns']) && ['cx', 'cy', 'tile'].every((c) => c in ((d['params'] as JsonObject)['columns'] as JsonObject)));
    expect(set, `${g.name}: the recipe expands into a marks@1 set`).toBeDefined();
    const params = obj(set!['params'], 'params');
    const columns = obj(params['columns'], 'columns');
    const count = g.cols * g.rows;
    const [cx, cy, tile] = ['cx', 'cy', 'tile'].map((c) => columnValues(columns[c], count, c));
    const flip = columns['flip'] === undefined ? Array(count).fill(0) as number[] : columnValues(columns['flip'], count, 'flip');
    const out: Expansion = { tile: Array(count).fill(-1) as number[], flip: Array(count).fill(0) as number[] };
    tile!.forEach((v, i) => { const at = cy![i]! * g.cols + cx![i]!; out.tile[at] = v; out.flip[at] = flip[i]!; });
    expect(out.tile.filter((v) => v < 0).length, `${g.name}: the recipe gives every cell a tile`).toBe(0);
    return out;
  });
}

export function firstDifference(lib: { tile: JsonValue[]; flip: JsonValue[] }, recipe: Expansion): number {
  return recipe.tile.findIndex((t, i) => lib.tile[i] !== t || lib.flip[i] !== recipe.flip[i]);
}
export const differing = (a: JsonValue[], b: JsonValue[]): number[] => a.flatMap((v, i) => (v !== b[i] ? [i] : []));
