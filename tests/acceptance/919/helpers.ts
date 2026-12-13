import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { expect } from 'vitest';
import { CC0, camera2d, lookOf, type Look } from '../157/helpers.ts';
import {
  DOC, FLICKS, REPO, TIMEOUT, arr, bgra, blake3, hex64, inconclusive, int, isObject, obj, present, presented, putEvidence, runShow, scenario,
  sha256, show, str, type JsonObject, type JsonValue,
} from '../501/helpers.ts';
import { decodePng } from '../516/helpers.ts';

export { DOC, REPO, TIMEOUT, arr, bgra, blake3, inconclusive, isObject, obj, putEvidence, sha256, show };
export { FULL, failsNaming, none, snapshotPicture, useShow, useTemp } from '../501/helpers.ts';
export type { JsonObject, JsonValue };
export interface Image { width: number; height: number; rgba: Uint8Array }

export const ID = {
  1: '#919.a10e2f30',
  2: '#919.9e45f194',
  3: '#919.e336a1cc',
  4: '#919.18f06ef6',
  5: '#919.8323076b',
  6: '#919.f956c323',
  7: '#919.f51495ba',
} as const;
export const AC = Object.fromEntries(Object.entries(ID).map(([n, id]) => [n, `AC${n} ${id}`])) as { [N in keyof typeof ID]: string };

const FPS = 30;
export const FRAME = FLICKS / FPS;
export const FLICKS_PER_MS = FLICKS / 1000;
export type Box = [number, number, number, number];
type Size = [number, number];

export const BURST = {
  size: [160, 120] as Size,
  emitter: [80, 80] as Size,
  spark: 6,
  frames: 18,
  union: [32, 32, 113, 98] as Box,
  cell: [83, 68] as Size,
  origin: [31, 31] as Size,
  pivot: [49, 49] as Size,
  beatFrame: 6,
} as const;

const settled = (k: number): number => Math.min(k, 15);
export function sparksAt(k: number): Box[] {
  const s = settled(k);
  return [
    [77, 77 - 3 * s, 6, 6],
    [77 - 3 * s, 77, 6, 6],
    [77 + 2 * s, 77, 6, 6],
    [77, 77 + s, 6, 6],
  ];
}

const linear = (target: string, from: number, to: number, end: string): JsonObject =>
  ({ target, type: 'f32', keys: { k0: { t: '0s', value: from, interp: 'linear' }, k1: { t: end, value: to, interp: 'linear' } } });
const order = (k: number): string => `a${String(k).padStart(3, '0')}`;
const rectIn = (id: string, k: number, box: Box, role: string, parent: string, extra: JsonObject = {}): JsonObject =>
  ({ id, kind: 'rect@1', name: `Rect ${id}`, order: order(k), parent, params: { box, paint: { fill: { role } } }, ...extra });
const group = (id: string, k: number, extra: JsonObject = {}): JsonObject => ({ id, kind: 'group@1', name: `Group ${id}`, order: order(k), params: {}, ...extra });
const itemsOf = (list: JsonObject[]): JsonObject => Object.fromEntries(list.map((i) => [String(i['id']), i]));
const tempoOf = (bpm: number, beats: number): JsonObject => ({ segments: [{ at: '0s', bpm, meter: [beats, 4], span: beats, ramp: 'none' }] });

export function burstDoc(): JsonObject {
  const [up, left, right, down] = sparksAt(0);
  return {
    format: 1, id: 'burst-919', profile: 'film', title: 'A one-shot burst', description: 'Four sparks fly out of one point for half a second and hold: the #919 acceptance tests\' burst.',
    size: BURST.size, camera: 'cam',
    items: itemsOf([
      camera2d(BURST.size),
      group('burst', 1, { anchors: { emitter: { pos: [BURST.emitter[0], BURST.emitter[1], 0], rot: [0, 0, 0] } } }),
      rectIn('up', 2, up!, 'accent', 'burst'),
      rectIn('left', 3, left!, 'ink', 'burst'),
      rectIn('right', 4, right!, 'accent', 'burst'),
      rectIn('down', 5, down!, 'ink', 'burst'),
    ]),
    transport: { span: '0.6s', frame_rate: [FPS, 1] },
    channels: {
      up: linear('items/up/params/box/1', 77, 32, '0.5s'),
      left: linear('items/left/params/box/0', 77, 32, '0.5s'),
      right: linear('items/right/params/box/0', 77, 107, '0.5s'),
      down: linear('items/down/params/box/1', 77, 92, '0.5s'),
    },
    tempo_map: tempoOf(300, 3),
    markers: { burst: { kind: 'section', t: '0s', name: 'burst' }, pop: { kind: 'beat', t: '1:2b' } },
  };
}

export const CUT = { frames: 15, beats: [{ kind: 'hit', time: 60, frame: 1, hold: 140 }, { kind: 'beat', time: 300, frame: 9, hold: 0 }] } as const;
export function swordCutDoc(): JsonObject {
  return {
    format: 1, id: 'sword-cut-919', profile: 'film', title: 'A sword cut', description: 'A blade cuts across, stops on its hit for 140 ms and lands a beat: the #919 acceptance tests\' act.',
    size: [160, 120], camera: 'cam',
    items: itemsOf([
      camera2d([160, 120]),
      { id: 'blade', kind: 'rect@1', name: 'Blade', order: order(1), params: { box: [20, 50, 40, 6], paint: { fill: { role: 'accent' } } }, at: { pos: [0, 0, 0] } },
    ]),
    transport: { span: '0.6s', frame_rate: [FPS, 1] },
    clips: { cut: { channels: { x: { target: 'slot:s/at/pos/0', type: 'f32', keys: { k0: { t: '0s', value: 0, interp: 'linear' }, k1: { t: '0.5s', value: 80, interp: 'linear' } } } } } },
    placements: { p: { clip: 'cut', slots: { s: 'blade' }, start: '0s' } },
    time_remaps: { stop: { target: 'p', map: { hitstop: { at: ['0.06s'], hold: '0.14s', then: 'lag' } } } },
    tempo_map: tempoOf(200, 2),
    markers: { cut: { kind: 'section', t: '0s', name: 'cut' }, beat: { kind: 'beat', t: '1:2b' } },
  };
}

export const INDEXED = {
  target: [320, 180] as Size,
  scale: 2,
  frames: 6,
  union: [146, 78, 168, 90] as Box,
  cell: [24, 14] as Size,
  origin: [145, 77] as Size,
  hot: [200, 100, 0] as [number, number, number],
} as const;
export const INDEXED_PALETTE: Record<string, string> = {
  p0: '#1a1c2c', p1: '#5d275d', p2: '#b13e53', p3: '#ef7d57', p4: '#ffcd75', p5: '#a7f070', p6: '#38b764', hot: '#c86400',
};
export const rgbOf = (hex: string): [number, number, number] => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as [number, number, number];
export const glowAt = (k: number): Box => [146 + k, 78, 6, 4];
export const CORE: Box = [150, 80, 10, 10];
const RAY: Box = [160, 84, 8, 1];
const doc2 = (b: Box): Box => [b[0] * INDEXED.scale, b[1] * INDEXED.scale, b[2] * INDEXED.scale, b[3] * INDEXED.scale];

function indexedLook(light: JsonValue): Look {
  const base = lookOf(`sheet-919-${light === 'none' ? 'unlit' : 'lit'}`);
  const def = JSON.parse(base.bytes.toString('utf8')) as JsonObject;
  const palette = { ...obj(def['palette'], 'palette') };
  const roles = { ...obj(def['roles'], 'roles') };
  for (const [role, hex] of Object.entries(INDEXED_PALETTE)) { palette[`c-${role}`] = hex; roles[role] = `c-${role}`; }
  const look = {
    ...def, description: 'A #919 acceptance look: an 8-colour indexed basis on a 320 × 180 target.', palette, roles,
    basis: { indexed: { size: INDEXED.target, scale: INDEXED.scale, palette: Object.keys(INDEXED_PALETTE), tables: {}, protected: [], snap: 'integer', light } },
  };
  const bytes = Buffer.from(`${JSON.stringify(look, null, 1)}\n`);
  return { id: base.id, sha: sha256(bytes), bytes };
}

export function indexedDoc(evidence: string, light: JsonValue): JsonObject {
  const look = indexedLook(light);
  putEvidence(evidence, look.bytes);
  const size: Size = [INDEXED.target[0] * INDEXED.scale, INDEXED.target[1] * INDEXED.scale];
  const glow = doc2(glowAt(0));
  return {
    format: 1, id: 'indexed-919', profile: 'film', title: 'An indexed spark', description: 'A block, a one-pixel ray and an additive glow on a 320 × 180 indexed look: the #919 acceptance tests\' indexed item.',
    size, camera: 'cam', look: { asset: `${look.id}@1`, theme: 'light' }, assets: { [look.id]: { sha256: look.sha, license: CC0 } },
    items: itemsOf([
      camera2d(size),
      group('fx', 1),
      rectIn('core', 2, doc2(CORE), 'p3', 'fx'),
      rectIn('ray', 3, doc2(RAY), 'p5', 'fx'),
      { ...group('glowing', 4), parent: 'fx', params: { blend: 'add' } },
      rectIn('glow', 5, glow, 'hot', 'glowing'),
    ]),
    transport: { span: '0.2s', frame_rate: [FPS, 1] },
    channels: { glow: linear('items/glow/params/box/0', glow[0], glow[0] + INDEXED.scale * INDEXED.frames, '0.2s') },
    markers: { fx: { kind: 'section', t: '0s', name: 'fx' } },
  };
}

interface SheetAsk { item?: string; pivot?: string; padding?: number; max?: number; scale?: number; loop?: boolean; light?: 'bake' | 'separate' }
export const sheetCall = (doc: string, out: string, frames: number, sheet: SheetAsk): JsonObject =>
  ({ call: 'export', doc, out, range: ['0f', `${frames}f`], frame_rate: [FPS, 1], video: { codec: 'sheet' }, sheet: sheet as unknown as JsonObject });

export function showRun(bin: string, evidence: string, docs: [string, JsonObject][], calls: JsonObject[], what: string, planted?: string): JsonObject[] {
  const sc = scenario(evidence, [...docs.map(([id, d]) => present(id, d)), ...calls], planted ? { planted } : {});
  const replies = runShow(bin, sc, what);
  docs.forEach(([id], i) => presented(replies[i]!, `${what}: document ${id}`));
  return replies.slice(docs.length);
}

interface Receipt { pages: string[]; light: string[]; json: string; cell: Size; frames: number; cols: number }
export function sheetReceipt(reply: JsonObject, what: string): Receipt {
  expect(reply['outcome'], `${what} is exported: ${show(reply)}`).toBe('exported');
  const s = obj(obj(reply['receipt'], `${what}: receipt`)['sheet'], `${what}: receipt.sheet`);
  const hashes = (k: string): string[] => arr(s[k], `${what}: receipt.sheet.${k}`).map((h, i) => hex64(h, `${what}: receipt.sheet.${k}[${i}]`));
  const cell = arr(s['cell'], `${what}: receipt.sheet.cell`).map((v, i) => int(v, `${what}: receipt.sheet.cell[${i}]`)) as Size;
  return { pages: hashes('pages'), light: hashes('light'), json: hex64(s['json'], `${what}: receipt.sheet.json`), cell, frames: int(s['frames'], `${what}: receipt.sheet.frames`), cols: int(s['cols'], `${what}: receipt.sheet.cols`) };
}

const pageName = (name: string, p: number): string => (p === 0 ? `${name}.png` : `${name}-${p}.png`);
const lightName = (name: string, p: number): string => (p === 0 ? `${name}-light.png` : `${name}-light-${p}.png`);
export interface Sheet { json: JsonObject; jsonBytes: Buffer; pages: Buffer[]; light: Buffer[]; files: string[] }
export function sheetFiles(out: string, pages: number, light: boolean, what: string): Sheet {
  const dir = dirname(out);
  const name = basename(out, '.json');
  const want = [`${name}.json`, ...Array.from({ length: pages }, (_, p) => pageName(name, p)), ...(light ? Array.from({ length: pages }, (_, p) => lightName(name, p)) : [])].sort();
  const files = existsSync(dir) ? readdirSync(dir).sort() : [];
  expect(files, `${what}: the export writes exactly ${want.join(', ')} beside ${out}`).toEqual(want);
  const jsonBytes = readFileSync(out);
  let json: JsonValue;
  try { json = JSON.parse(jsonBytes.toString('utf8')) as JsonValue; } catch (e) { return expect.fail(`${what}: ${name}.json is not JSON: ${(e as Error).message}`); }
  return {
    json: obj(json, `${what}: ${name}.json`), jsonBytes, files,
    pages: Array.from({ length: pages }, (_, p) => readFileSync(join(dir, pageName(name, p)))),
    light: light ? Array.from({ length: pages }, (_, p) => readFileSync(join(dir, lightName(name, p)))) : [],
  };
}

export function picture(bytes: Buffer, what: string): Image {
  const img = decodePng(bytes);
  expect(typeof img === 'string' ? img : '', `${what} is a PNG this suite reads`).toBe('');
  return img as Image;
}

interface Listed { name: string; page: number; rect: Box; duration: number }
export function framesOf(json: JsonObject, what: string): Listed[] {
  return arr(json['frames'], `${what}: frames (the array form)`).map((v, k) => {
    const f = obj(v, `${what}: frames[${k}]`);
    const r = obj(f['frame'], `${what}: frames[${k}].frame`);
    return {
      name: str(f['filename'], `${what}: frames[${k}].filename`),
      page: int(f['page'], `${what}: frames[${k}].page`),
      rect: ['x', 'y', 'w', 'h'].map((key) => int(r[key], `${what}: frames[${k}].frame.${key}`)) as Box,
      duration: int(f['duration'], `${what}: frames[${k}].duration`),
    };
  });
}
export const metaOf = (json: JsonObject, what: string): JsonObject => obj(json['meta'], `${what}: meta`);
export function pivotOf(meta: JsonObject, what: string): Size {
  const p = obj(meta['pivot'], `${what}: meta.pivot`);
  return [int(p['x'], `${what}: meta.pivot.x`), int(p['y'], `${what}: meta.pivot.y`)];
}
export function cellOf(meta: JsonObject, what: string): Size {
  const c = obj(meta['cell'], `${what}: meta.cell`);
  return [int(c['w'], `${what}: meta.cell.w`), int(c['h'], `${what}: meta.cell.h`)];
}

export function sizeFailures(frames: Listed[]): string[] {
  const [, , w0, h0] = frames[0]!.rect;
  return frames.flatMap((f, k) => (f.rect[2] === w0 && f.rect[3] === h0 ? [] : [`frame ${k}'s rect is ${f.rect[2]} × ${f.rect[3]} px, frame 0's ${w0} × ${h0} px`]));
}

export function durationFailures(frames: Listed[], total: number): string[] {
  const out: string[] = [];
  let sum = 0;
  frames.forEach((f, k) => {
    if (f.duration !== 33 && f.duration !== 34) out.push(`frame ${k} lasts ${f.duration} ms, not 33 or 34`);
    sum += f.duration;
    if (Math.abs(FPS * sum - 1000 * (k + 1)) * 2 > FPS) out.push(`frame ${k} ends at ${sum} ms, more than 0.5 ms from its flick ${(k + 1) * FRAME} (${((k + 1) * 1000) / FPS} ms)`);
  });
  if (sum !== total) out.push(`the durations sum to ${sum} ms, not ${total}`);
  return out;
}

export function gridFailures(frames: Listed[], cell: Size, cols: number, perPage: number): string[] {
  return frames.flatMap((f, k) => {
    const j = k % perPage;
    const want: Box = [(j % cols) * cell[0], Math.floor(j / cols) * cell[1], cell[0], cell[1]];
    const page = Math.floor(k / perPage);
    return f.page === page && f.rect.every((v, i) => v === want[i]) ? [] : [`frame ${k} sits at page ${f.page} rect ${f.rect.join(', ')}, not page ${page} rect ${want.join(', ')}`];
  });
}

export function crop(img: Image, [x, y, w, h]: Box): Image {
  const rgba = Buffer.alloc(w * h * 4);
  for (let row = 0; row < h; row++) rgba.set(img.rgba.subarray(((y + row) * img.width + x) * 4, ((y + row) * img.width + x + w) * 4), row * w * 4);
  return { width: w, height: h, rgba };
}
export const cellsOf = (pages: Image[], frames: Listed[]): Image[] => frames.map((f) => crop(pages[f.page]!, f.rect));
export const rgbaAt = (img: Image, x: number, y: number): number[] => Array.from(img.rgba.subarray((y * img.width + x) * 4, (y * img.width + x) * 4 + 4));

export function placementFailures(cells: Image[], origin: Size, drawn: (k: number) => Box[]): string[] {
  const out: string[] = [];
  cells.forEach((c, k) => {
    const boxes = drawn(k);
    for (let y = 0; y < c.height; y++) for (let x = 0; x < c.width; x++) {
      const [dx, dy] = [origin[0] + x + 0.5, origin[1] + y + 0.5];
      const want = boxes.some(([bx, by, bw, bh]) => dx > bx && dx < bx + bw && dy > by && dy < by + bh);
      const got = rgbaAt(c, x, y)[3]! >= 128;
      if (want !== got) { out.push(`frame ${k}'s cell pixel (${x}, ${y}) is ${got ? 'drawn' : 'clear'}, where the item at document pixel (${origin[0] + x}, ${origin[1] + y}) is ${want ? 'drawn' : 'clear'}`); return; }
    }
  });
  return out;
}

export function sameCells(got: Image[], want: Image[], what: string): string[] {
  if (got.length !== want.length) return [`${what}: ${got.length} frames, not ${want.length}`];
  return want.flatMap((w, k) => {
    const g = got[k]!;
    if (g.width !== w.width || g.height !== w.height) return [`${what}: frame ${k} is ${g.width} × ${g.height}, the cell ${w.width} × ${w.height}`];
    const at = g.rgba.findIndex((v, i) => v !== w.rgba[i]);
    return at < 0 ? [] : [`${what}: frame ${k} differs from cell ${k} at pixel (${(at >> 2) % w.width}, ${Math.floor((at >> 2) / w.width)})`];
  });
}

export const macOnly = (what: string): void => { if (process.platform !== 'darwin') inconclusive(`${what} is a same-machine GPU proof, macOS only for now (#140, #230): platform ${process.platform}`); };

interface Tool { dir: string; entry: string }
const IMPORT = join(REPO, 'packages', 'jobs', 'import');
let found: Tool | null = null;
async function spriteTool(): Promise<Tool> {
  if (found) return found;
  const tools: { kind: string; tool: string; run: Tool }[] = [];
  const deep = new Proxy({}, { get: (_t, n) => (n === 'then' ? undefined : n === 'registerJobTool' ? async (kind: string, d: { tool: string; run: Tool }) => { tools.push({ kind, tool: d.tool, run: d.run }); } : async () => undefined) });
  await ((await import(pathToFileURL(join(IMPORT, 'index.ts')).href)) as { default: (d: unknown) => Promise<void> }).default(deep);
  const sprites = tools.filter((t) => t.kind === 'import' && /^sprites?[a-z0-9_-]*@\d+\.\d+\.\d+$/.test(t.tool));
  expect(sprites.map((t) => t.tool).length, `packages/jobs/import registers one sprite tool of kind import: ${show(tools.map((t) => t.tool))}`).toBe(1);
  found = sprites[0]!.run;
  return found;
}

interface Imported { outputs: Record<string, Buffer>; refused: string | null }
export async function importSheet(json: Buffer, pages: Buffer[]): Promise<Imported> {
  const run = await spriteTool();
  const line = JSON.stringify({ params: { from: 'sprites' }, inputs: { file: json.toString('base64'), image: pages.map((p) => p.toString('base64')) } });
  const r = spawnSync(process.execPath, [join(IMPORT, run.dir, run.entry)], { cwd: join(IMPORT, run.dir), input: `${line}\n`, encoding: 'utf8', maxBuffer: 1 << 30, timeout: 600_000, killSignal: 'SIGKILL', env: { PATH: process.env['PATH'] ?? '', HOME: process.env['HOME'] ?? '' } });
  expect(r.status, `the sprite tool exits 0: ${(r.stderr ?? '').slice(-1500)}`).toBe(0);
  const answer = obj(JSON.parse((r.stdout ?? '').trim().split('\n').pop() || '{}') as JsonValue, 'the sprite tool\'s answer');
  if (typeof answer['refused'] === 'string') return { outputs: {}, refused: answer['refused'] };
  const outputs = obj(answer['outputs'], 'the sprite tool\'s outputs');
  return { outputs: Object.fromEntries(Object.entries(outputs).map(([k, v]) => [k, Buffer.from(str(v, `output ${k}`), 'base64')])), refused: null };
}
export function imported(i: Imported, what: string): Record<string, Buffer> {
  expect(i.refused, `${what}: the sprite import takes the sheet`).toBeNull();
  return i.outputs;
}
export function importedFrames(outputs: Record<string, Buffer>, what: string): Image[] {
  const names = Object.keys(outputs).filter((n) => /^frame\.\d+$/.test(n)).sort((a, b) => Number(a.slice(6)) - Number(b.slice(6)));
  expect(names, `${what}: frame.0 to frame.${names.length - 1}, one a frame`).toEqual(names.map((_, k) => `frame.${k}`));
  return names.map((n) => picture(outputs[n]!, `${what}: ${n}`));
}
export const jsonOutput = (outputs: Record<string, Buffer>, name: string, what: string): JsonObject => {
  expect(Object.keys(outputs), `${what}: the import writes ${name}`).toContain(name);
  return obj(JSON.parse(outputs[name]!.toString('utf8')) as JsonValue, `${what}: ${name}`);
};

export function flicksOf(v: JsonValue | undefined, what: string): number {
  if (typeof v === 'number' && Number.isSafeInteger(v)) return v;
  const m = typeof v === 'string' ? /^(\d+(?:\.\d+)?)(ms|s)$/.exec(v) : null;
  expect(m, `${what} is flicks or a time literal, got ${show(v)}`).not.toBeNull();
  return Math.round(Number(m![1]) * (m![2] === 'ms' ? FLICKS_PER_MS : FLICKS));
}
