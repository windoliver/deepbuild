import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export type Pt = [number, number];
export type V3 = [number, number, number];
export type Rgb = [number, number, number];
export type Box = [number, number, number, number];
export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };

export const FLICKS = 705_600_000;
export const FRAME: Pt = [1920, 1080];
export const REFERENCE_WINDOW: Pt = [1512, 982];
export const SAFE = 48;
export const VIEW = { distance: 1.2, angle: 35, fov: 40 } as const;
export const DESK = { size: [1.6, 0.04, 0.9] as V3, at: [0, -0.02, 0] as V3 };
export const BOOK_HALF = { size: [0.22, 0.3] as Pt, bezel: 0.01, depth: 0.04, screenStandsProud: 1e-4 } as const;
export const LYING_FACE_UP: V3 = [-90, 0, 0];
export const WINDOW_STANDS_PROUD = 1e-4;
export const LEAF = { size: [0.2, 0.28] as Pt, texelsPerMetre: 3200, centre: [0.11, BOOK_HALF.depth + BOOK_HALF.screenStandsProud + WINDOW_STANDS_PROUD, 0] as V3 };
export const VERSO_CENTRE_X = -0.11;
export const TEXELS: Pt = [640, 896];
export const TYPE = { font: 'mono', size: 13, line: 17, advanceInEm: 0.6 } as const;
export const ADVANCE = TYPE.advanceInEm * TYPE.size;
export const TEXT_AT: Pt = [64, 64];
export const COLUMNS = 66;
export const TEXT_BOX = { w: (COLUMNS + 0.5) * ADVANCE, h: 170 };
export const RULE: Box = [20, 48, 24, 180];
export const ITEM = 'page';
export const INSET = 'leaf';
export const LENS_DEFAULTS = { zoom: 2, radius: 72 } as const;
export const PENCIL = { from: -0.15, to: 0, z: 0.22 } as const;

export const SOURCE = [
  'Why a kettle sings',
  'Water at the base of a kettle turns to vapor first. The bubbles rise into cooler water and collapse, and each collapse taps the metal wall. Many taps a second blend into one steady tone.',
  'vapor: water as a gas',
  'pitch: how high a tone sounds',
  'pitch = taps / time',
  'Predict: does the tone rise or fall as the water heats?',
] as const;
export const TEXT = SOURCE.join('\n');
export const KINDS = ['the heading', 'the lesson', 'the first key word', 'the second key word', 'the formula', 'the question'] as const;

export interface Wrapped { rows: string[]; spare: number; overshoot: number }
export function wrapAtColumns(text: string, columns: number): Wrapped {
  const rows: string[] = [];
  let row = '';
  let spare = Infinity;
  let overshoot = Infinity;
  for (const word of text.split(' ')) {
    const next = row === '' ? word : `${row} ${word}`;
    if (next.length <= columns) { row = next; continue; }
    spare = Math.min(spare, columns - row.length);
    overshoot = Math.min(overshoot, next.length - columns);
    rows.push(row);
    row = word;
  }
  rows.push(row);
  return { rows, spare, overshoot };
}

export interface Block { n: number; id: string; kind: string; text: string; bytes: Uint8Array; rows: string[]; top: number; bottom: number; width: number; centre: Pt }
export const blockId = (n: number): string => `${ITEM}#line:${n}`;
function blocksOf(source: readonly string[]): Block[] {
  let top = TEXT_AT[1];
  return source.map((text, k) => {
    const { rows } = wrapAtColumns(text, COLUMNS);
    const width = Math.max(...rows.map((r) => r.length)) * ADVANCE;
    const bottom = top + rows.length * TYPE.line;
    const block: Block = {
      n: k + 1, id: blockId(k + 1), kind: KINDS[k] ?? `block ${k + 1}`, text, bytes: new TextEncoder().encode(text), rows, top, bottom, width,
      centre: [TEXT_AT[0] + width / 2, (top + bottom) / 2],
    };
    top = bottom;
    return block;
  });
}
export const BLOCKS = blocksOf(SOURCE);
export const BLOCK_IDS = BLOCKS.map((b) => b.id);
export const READING_ORDER = BLOCK_IDS;
export const TEXT_BOTTOM = BLOCKS[BLOCKS.length - 1]!.bottom;
export const blockNamed = (id: string): Block | undefined => BLOCKS.find((b) => b.id === id);

export function blockAtTexel([u, v]: Pt): Block | null {
  const block = BLOCKS.find((b) => v >= b.top && v < b.bottom);
  if (!block) return null;
  const row = block.rows[Math.floor((v - block.top) / TYPE.line)];
  if (row === undefined) return null;
  return u >= TEXT_AT[0] && u <= TEXT_AT[0] + row.length * ADVANCE ? block : null;
}
export function texelsFromLineBoxEdge([u, v]: Pt): number {
  const edges = [TEXT_AT[1], ...BLOCKS.map((b) => b.bottom)];
  const vertical = Math.min(...edges.map((e) => Math.abs(v - e)));
  const block = BLOCKS.find((b) => v >= b.top && v < b.bottom);
  const row = block?.rows[Math.floor((v - block.top) / TYPE.line)];
  const horizontal = row === undefined ? Infinity : Math.min(Math.abs(u - TEXT_AT[0]), Math.abs(u - (TEXT_AT[0] + row.length * ADVANCE)));
  return Math.min(vertical, horizontal);
}

const rad = (deg: number): number => (deg * Math.PI) / 180;
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const times = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: V3): V3 => times(a, 1 / Math.hypot(a[0], a[1], a[2]));

export const EYE: V3 = add(LEAF.centre, times([0, Math.sin(rad(VIEW.angle)), Math.cos(rad(VIEW.angle))], VIEW.distance));
export interface Pinhole { position: V3; target: V3; fov: number; size: Pt }
export const pinhole = (size: Pt = FRAME): Pinhole => ({ position: EYE, target: LEAF.centre, fov: VIEW.fov, size });
function axes(c: Pinhole): { forward: V3; right: V3; up: V3; focal: number } {
  const forward = unit(sub(c.target, c.position));
  const right = unit(cross(forward, [0, 1, 0]));
  return { forward, right, up: cross(right, forward), focal: Math.max(c.size[0], c.size[1]) / 2 / Math.tan(rad(c.fov) / 2) };
}
export function projected(c: Pinhole, p: V3): Pt {
  const { forward, right, up, focal } = axes(c);
  const d = sub(p, c.position);
  const depth = dot(d, forward);
  return [c.size[0] / 2 + (focal * dot(d, right)) / depth, c.size[1] / 2 - (focal * dot(d, up)) / depth];
}
export const leafPoint = ([u, v]: Pt): V3 => [
  LEAF.centre[0] - LEAF.size[0] / 2 + u / LEAF.texelsPerMetre, LEAF.centre[1], LEAF.centre[2] - LEAF.size[1] / 2 + v / LEAF.texelsPerMetre,
];
export const frameOfTexel = (texel: Pt, size: Pt = FRAME): Pt => projected(pinhole(size), leafPoint(texel));
export function texelOfFrame([x, y]: Pt, size: Pt = FRAME): Pt {
  const c = pinhole(size);
  const { forward, right, up, focal } = axes(c);
  const ray = add(forward, add(times(right, (x - size[0] / 2) / focal), times(up, -(y - size[1] / 2) / focal)));
  const along = (LEAF.centre[1] - c.position[1]) / ray[1];
  const hit = add(c.position, times(ray, along));
  return [(hit[0] - (LEAF.centre[0] - LEAF.size[0] / 2)) * LEAF.texelsPerMetre, (hit[2] - (LEAF.centre[2] - LEAF.size[1] / 2)) * LEAF.texelsPerMetre];
}
export const leafCorners = (size: Pt = FRAME): Pt[] =>
  ([[0, 0], [TEXELS[0], 0], [TEXELS[0], TEXELS[1]], [0, TEXELS[1]]] as Pt[]).map((t) => frameOfTexel(t, size));
export const sightAngleToLeaf = (): number => {
  const sight = unit(sub(LEAF.centre, EYE));
  return (Math.asin(Math.abs(sight[1])) * 180) / Math.PI;
};
export const eyeToLeafCentre = (): number => Math.hypot(...sub(LEAF.centre, EYE));

export function frameLinearTexel([x, y]: Pt): Pt {
  const [tl, tr, br, bl] = leafCorners() as [Pt, Pt, Pt, Pt];
  const t = (y - tl[1]) / (bl[1] - tl[1]);
  const left = tl[0] + (bl[0] - tl[0]) * t;
  const rightEdge = tr[0] + (br[0] - tr[0]) * t;
  return [((x - left) / (rightEdge - left)) * TEXELS[0], t * TEXELS[1]];
}

const pxPerTexel = (texel: Pt, step: Pt): number => {
  const a = frameOfTexel(texel);
  const b = frameOfTexel([texel[0] + step[0], texel[1] + step[1]]);
  return Math.hypot(b[0] - a[0], b[1] - a[1]);
};
export function sizeOnFrame(): { low: number; high: number; tallest: number; widest: number } {
  const rows = BLOCKS.flatMap((b) => b.rows.map((_, r): Pt => [TEXT_AT[0] + b.width / 2, b.top + (r + 0.5) * TYPE.line]));
  const tall = rows.map((t) => TYPE.size * pxPerTexel(t, [0, 1]));
  const wide = rows.map((t) => TYPE.size * pxPerTexel(t, [1, 0]));
  return { low: 0.9 * Math.min(...tall), high: 1.1 * Math.max(...wide), tallest: Math.max(...tall), widest: Math.max(...wide) };
}

interface ShippedLook { type?: Record<string, { size?: number }>; palette?: Record<string, string>; roles?: Record<string, JsonValue> }
const SHIPPED_CLEAN_LOOK = 'crates/deep-canvas-marks/looks/clean.json';
const shippedCleanLook = (): ShippedLook => JSON.parse(readFileSync(fileURLToPath(new URL(`../../../${SHIPPED_CLEAN_LOOK}`, import.meta.url)), 'utf8')) as ShippedLook;
export function lookMinimum(): number {
  const sizes = Object.values(shippedCleanLook().type ?? {}).map((role) => role.size).filter((s): s is number => typeof s === 'number');
  if (!sizes.length) throw Error(`the shipped clean look, ${SHIPPED_CLEAN_LOOK}, gives no text sizes`);
  return Math.min(...sizes);
}
export function roleOfTheLook(role: string): Rgb {
  const look = shippedCleanLook();
  const named = look.roles?.[role];
  const hex = typeof named === 'string' ? look.palette?.[named] : undefined;
  if (!hex || !/^#[0-9a-f]{6}$/i.test(hex)) throw Error(`the shipped clean look, ${SHIPPED_CLEAN_LOOK}, gives the role ${role} no opaque palette color`);
  return [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)];
}

export const graphemesToRead = (): number => TEXT.replace(/\s/gu, '').length;
export const holdNeeded = (): number => Math.max(1.5, 1.5 + graphemesToRead() / 15);

export interface Sample { n: number; texel: Pt; at: Pt; block: string | null; where: string }
export const LINE_ACROSS = { from: [70, 54] as Pt, to: [100, 210] as Pt, clearOfEdge: 3 } as const;
function samplesAcross(): Sample[] {
  const edges = [TEXT_AT[1], ...BLOCKS.map((b) => b.bottom)];
  const rowMiddles = [BLOCKS[0]!.top + TYPE.line / 2, ...BLOCKS[1]!.rows.map((_, r) => BLOCKS[1]!.top + (r + 0.5) * TYPE.line), BLOCKS[5]!.top + TYPE.line / 2];
  const downThePage = [...edges.flatMap((e) => [e - LINE_ACROSS.clearOfEdge, e + LINE_ACROSS.clearOfEdge]), ...rowMiddles, TEXT_BOTTOM + 8].sort((a, b) => a - b);
  const { from, to } = LINE_ACROSS;
  return downThePage.map((v, k) => {
    const texel: Pt = [from[0] + ((v - from[1]) * (to[0] - from[0])) / (to[1] - from[1]), v];
    const block = blockAtTexel(texel);
    const edge = edges.find((e) => Math.abs(v - e) <= LINE_ACROSS.clearOfEdge);
    const where = edge === undefined ? (block ? `inside ${block.id}` : 'below the text') : `${LINE_ACROSS.clearOfEdge} texels ${v < edge ? 'above' : 'below'} the line boxes' edge at v = ${edge}`;
    return { n: k + 1, texel, at: frameOfTexel(texel), block: block?.id ?? null, where };
  });
}
export const SAMPLES = samplesAcross();

export const LENS_PROBE = {
  pointer: [70, BLOCKS[1]!.top + 1.5 * TYPE.line] as Pt,
  ruleMiddle: [RULE[0] + RULE[2] / 2, BLOCKS[1]!.top + 1.5 * TYPE.line] as Pt,
  ruleNearEdge: [RULE[0] + 6, BLOCKS[1]!.top + 1.5 * TYPE.line] as Pt,
  blankMargin: [(RULE[0] + RULE[2] + TEXT_AT[0]) / 2, BLOCKS[1]!.top + 1.5 * TYPE.line] as Pt,
  untouchedAt: 1.5,
} as const;
export function magnified(pointer: Pt, source: Pt, zoom: number): Pt {
  return [pointer[0] + zoom * (source[0] - pointer[0]), pointer[1] + zoom * (source[1] - pointer[1])];
}

export const PROBE = { item: 'probe', driver: 'spot', path: 'items/probe/at/pos/0', side: 8, y: 1056, origin: 200, pitch: 40 } as const;
export const probeSlot = (n: number): Pt => [PROBE.origin + PROBE.pitch * n + PROBE.side / 2, PROBE.y + PROBE.side / 2];
export const PROBE_STRIP_TOP = FRAME[1] - SAFE;

export interface BookOptions {
  id: string;
  reading?: 'lens' | 'none';
  lens?: JsonObject;
  span?: number;
  fps?: number;
  probe?: boolean;
  logic?: { program: string; reads: string[] };
  pencilRolls?: boolean;
}
const lit = (rgb: Rgb): JsonObject => ({ kind: 'material@1', params: { base_color: [...rgb, 1], roughness: 0.7 } });
const slab = (size: V3, at: V3, material: string, extra: JsonObject = {}): JsonObject => ({ kind: 'mark.box@1', params: { size: [...size] }, at: { pos: [...at] }, material, ...extra });
const filled = (order: string, box: Box, role: string): JsonObject => ({ kind: 'rect@1', order, params: { box: [...box], paint: { fill: { role } } } });
const LICENSE: JsonObject = { id: 'CC0-1.0', terms: 'Public domain dedication.', shareable: true, credit: 'Made by the #1184 acceptance tests at test time.' };

export function pageEntry(o: Pick<BookOptions, 'reading' | 'lens'>): JsonObject {
  return {
    kind: 'text@1', order: 'a2',
    params: {
      text: TEXT, font: TYPE.font, size: TYPE.size, line_height: TYPE.line, box: { ...TEXT_BOX }, list: { marker: 'none', indent: 0 },
      paint: { fill: { role: 'ink' } }, ...(o.reading ? { reading: o.reading } : {}), ...(o.lens ? { lens: o.lens } : {}),
    },
    at: { pos: [TEXT_AT[0], TEXT_AT[1], 0] },
  };
}
export function bookDocument(o: BookOptions): JsonObject {
  const half = (x: number): JsonObject => ({
    kind: 'display@1', params: { size: [...BOOK_HALF.size], bezel: BOOK_HALF.bezel }, at: { pos: [x, BOOK_HALF.depth / 2, 0], rot: [...LYING_FACE_UP] }, material: 'cover-mat',
  });
  const items: Record<string, JsonObject> = {
    cam: { kind: 'camera@1', params: { projection: 'perspective', position: [...EYE], target: [...LEAF.centre], fov: VIEW.fov, near: 0.05, far: 50 } },
    sky: { kind: 'sky@1', params: { top: [0.15, 0.3, 0.75, 1], low: [0.45, 0.6, 0.85, 1], ambient_top: [0.25, 0.25, 0.25], ambient_low: [0.1, 0.1, 0.1] } },
    sun: { kind: 'light.sun@1', params: { illuminance: 3, color: [1, 1, 1], shadow: false }, at: { rot: [-50, 150, 0] } },
    'desk-mat': lit([0.3, 0.2, 0.12]),
    'cover-mat': lit([0.3, 0.07, 0.05]),
    desk: slab(DESK.size, DESK.at, 'desk-mat'),
    'book-right': half(LEAF.centre[0]),
    'book-left': half(VERSO_CENTRE_X),
    verso: {
      kind: 'inset@1',
      params: {
        face: 'book-left#screen', size: [...LEAF.size], px_per_unit: LEAF.texelsPerMetre, overflow: 'mask',
        content: { 'verso-paper': filled('a0', [0, 0, TEXELS[0], TEXELS[1]], 'ground'), 'verso-plate': filled('a1', [64, 64, 512, 320], 'muted') },
      },
    },
    [INSET]: {
      kind: 'inset@1',
      params: {
        face: 'book-right#screen', size: [...LEAF.size], px_per_unit: LEAF.texelsPerMetre, overflow: 'mask',
        content: { paper: filled('a0', [0, 0, TEXELS[0], TEXELS[1]], 'ground'), rule: filled('a1', RULE, 'accent'), [ITEM]: pageEntry(o) },
      },
    },
  };
  const extra: JsonObject = {};
  if (o.pencilRolls) {
    items['pencil-mat'] = lit([0.8, 0.6, 0.1]);
    items['pencil'] = slab([0.18, 0.008, 0.008], [PENCIL.from, 0.004, PENCIL.z], 'pencil-mat');
    extra['channels'] = { roll: { target: 'items/pencil/at/pos/0', type: 'f32', keys: { k0: { t: '0s', value: PENCIL.from, interp: 'linear' }, k1: { t: `${o.span ?? 12}s`, value: PENCIL.to, interp: 'linear' } } } };
  }
  if (o.probe) {
    items[PROBE.item] = { kind: 'rect@1', params: { box: [0, 0, PROBE.side, PROBE.side], paint: { fill: { role: 'accent' } } }, at: { pos: [PROBE.origin, PROBE.y, 0] } };
    extra['drivers'] = { [PROBE.driver]: { target: PROBE.path, expr: `${PROBE.origin} + ${PROBE.pitch} * text_at(${ITEM})` } };
  }
  const modules: JsonObject = { scene3d: '^1', marks2d: '^1', effects: '^1' };
  if (o.logic) {
    items['brain'] = {
      kind: 'logic@1',
      params: { program: o.logic.program, step_rate: 60, ...(o.logic.reads.length ? { reads: [...o.logic.reads] } : {}), writes: { ticks: { type: 'i32', count: 1 } } },
    };
    extra['assets'] = { ticker_program: { sha256: o.logic.program, license: LICENSE } };
    modules['logic'] = '^1';
  }
  const withIds: JsonObject = {};
  let order = 0;
  for (const [id, item] of Object.entries(items)) withIds[id] = { id, name: id, order: `a${String(order++).padStart(4, '0')}`, layer: 'main', ...item };
  return {
    format: 1, id: o.id, profile: 'scene', title: `An open book on a desk (${o.id})`,
    description: 'An acceptance fixture for the reading lens: a page of six blocks on a book lying open on a desk.',
    size: [...FRAME], safe: SAFE, camera: 'cam', seed: 1184,
    transport: { span: `${o.span ?? 2}s`, frame_rate: [o.logic ? 60 : (o.fps ?? 10), 1] },
    requires: { modules }, budget: { class: 'showpiece' },
    layers: { main: { writer: 'agent-a', title: 'Main', order: 'a0' } }, ...extra, items: withIds,
  };
}
export function asAWriterSendsIt(document: JsonObject): JsonObject {
  const out = JSON.parse(JSON.stringify(document)) as JsonObject;
  delete out['layers'];
  for (const item of Object.values(out['items'] as JsonObject)) delete (item as JsonObject)['layer'];
  return out;
}
export function asTheHubStoresIt(document: JsonObject, id: string): JsonObject {
  const out = JSON.parse(JSON.stringify(document)) as JsonObject;
  out['id'] = id;
  out['layers'] = { 'you-main': { writer: 'you:you', title: 'You', order: 'a0' } };
  for (const item of Object.values(out['items'] as JsonObject)) (item as JsonObject)['layer'] = 'you-main';
  return out;
}

const leb = (n: number): number[] => { const out: number[] = []; let v = n; do { let b = v & 0x7f; v >>>= 7; if (v) b |= 0x80; out.push(b); } while (v); return out; };
const sleb = (n: number): number[] => {
  const out: number[] = []; let v = n; let more = true;
  while (more) { let b = v & 0x7f; v >>= 7; more = !((v === 0 && !(b & 0x40)) || (v === -1 && b & 0x40)); if (more) b |= 0x80; out.push(b); }
  return out;
};
const section = (id: number, body: number[]): number[] => [id, ...leb(body.length), ...body];
const named = (text: string): number[] => [...leb(text.length), ...[...text].map((c) => c.charCodeAt(0))];
export const WRITES_AT = 4096;
export function tickerProgram(): Uint8Array {
  const I32 = 0x7f; const I64 = 0x7e; const FUNC = 0x60;
  const constant = (n: number): number[] => [I32, 0x00, 0x41, ...sleb(n), 0x0b];
  const body = (code: number[]): number[] => { const b = [0x00, ...code, 0x0b]; return [...leb(b.length), ...b]; };
  const storeStep = [0x41, ...sleb(WRITES_AT), 0x20, 0x00, 0xa7, 0x36, 0x02, 0x00];
  return Uint8Array.from([
    0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00,
    ...section(1, [0x01, FUNC, 0x01, I64, 0x00]),
    ...section(3, [0x02, 0x00, 0x00]),
    ...section(5, [0x01, 0x01, 0x01, 0x01]),
    ...section(6, [0x02, ...constant(0), ...constant(WRITES_AT)]),
    ...section(7, [0x05, ...named('memory'), 0x02, 0x00, ...named('reads_at'), 0x03, 0x00, ...named('writes_at'), 0x03, 0x01, ...named('init'), 0x00, 0x00, ...named('step'), 0x00, 0x01]),
    ...section(10, [0x02, ...body([]), ...body(storeStep)]),
  ]);
}

export interface Card { text: string; size: number; box: Box }
export interface Lens { item: string; block: string; at: Pt; radius: number; zoom: number; card: Card }
export interface Seen { lens: Lens | null; problem: string | null }

const isObject = (v: JsonValue | undefined): v is JsonObject => typeof v === 'object' && v !== null && !Array.isArray(v);
const numbers = (v: JsonValue | undefined, n: number): number[] | null =>
  (Array.isArray(v) && v.length === n && v.every((x) => typeof x === 'number' && Number.isFinite(x)) ? (v as number[]) : null);
const shown = (v: unknown, n = 600): string => (JSON.stringify(v) ?? 'undefined').slice(0, n);
export const xy = (p: readonly number[], digits = 2): string => `(${p.map((x) => x.toFixed(digits)).join(', ')})`;

export function lensRow(reply: JsonObject): Seen {
  if (!('lens' in reply)) return { lens: null, problem: `the view's reply holds no \`lens\` member (its members: ${Object.keys(reply).join(', ') || 'none'})` };
  const row = reply['lens'];
  if (row === null) return { lens: null, problem: null };
  if (!isObject(row)) return { lens: null, problem: `the view's \`lens\` is neither null nor an object: ${shown(row)}` };
  const at = numbers(row['at'], 2);
  const card = row['card'];
  const box = isObject(card) ? numbers(card['box'], 4) : null;
  const wrong: string[] = [];
  if (typeof row['item'] !== 'string') wrong.push('item, the text item\'s ID');
  if (typeof row['block'] !== 'string') wrong.push('block, the open block\'s ID');
  if (!at) wrong.push('at, [x, y] px');
  if (typeof row['radius'] !== 'number') wrong.push('radius, px');
  if (typeof row['zoom'] !== 'number') wrong.push('zoom');
  if (!isObject(card)) wrong.push('card, {text, size, box}');
  else {
    if (typeof card['text'] !== 'string') wrong.push('card.text, a string');
    if (typeof card['size'] !== 'number') wrong.push('card.size, px');
    if (!box) wrong.push('card.box, [x, y, w, h] px');
  }
  if (wrong.length) return { lens: null, problem: `the view's \`lens\` row lacks ${wrong.join('; ')}: ${shown(row)}` };
  const c = card as JsonObject;
  return {
    lens: {
      item: row['item'] as string, block: row['block'] as string, at: at as Pt, radius: row['radius'] as number, zoom: row['zoom'] as number,
      card: { text: c['text'] as string, size: c['size'] as number, box: box as Box },
    },
    problem: null,
  };
}

export function openedFailures(seen: Seen, block: string | null, pointer: Pt | null, where: string): string[] {
  if (seen.problem) return [`${where}: ${seen.problem}`];
  const { lens } = seen;
  if (block === null) return lens ? [`${where}: a card is open for ${lens.block}, where the pointer is over no block of the item ${ITEM} and focus has reached none`] : [];
  if (!lens) return [`${where}: no card is open, want the card of ${block}`];
  const failures: string[] = [];
  if (lens.item !== ITEM) failures.push(`${where}: the lens row names the item ${lens.item}, not ${ITEM}`);
  if (lens.block !== block) failures.push(`${where}: the open card is ${lens.block}'s, not ${block}'s`);
  if (pointer && Math.hypot(lens.at[0] - pointer[0], lens.at[1] - pointer[1]) > 0.5) failures.push(`${where}: the lens draws at ${xy(lens.at)}, not over the pointer at ${xy(pointer)}`);
  return failures;
}
export function readableFailures(lens: Lens, minimum: number, where: string, frame: Pt = FRAME, safe = SAFE): string[] {
  const failures: string[] = [];
  const [x, y, w, h] = lens.card.box;
  if (lens.card.text === '') failures.push(`${where}: the card of ${lens.block} shows no text`);
  if (!(lens.card.size >= minimum)) failures.push(`${where}: the card of ${lens.block} sets its text at ${lens.card.size} px, under the look's minimum ${minimum} px`);
  if (!(w > 0 && h > 0)) failures.push(`${where}: the card of ${lens.block} has no extent: its box is ${xy(lens.card.box)}`);
  if (x < safe || y < safe || x + w > frame[0] - safe || y + h > frame[1] - safe) {
    failures.push(`${where}: the card of ${lens.block}, ${xy([x, y])} to ${xy([x + w, y + h])}, leaves the safe area (${safe} to ${frame[0] - safe} by ${safe} to ${frame[1] - safe})`);
  }
  return failures;
}
export const pxFromBox = ([px, py]: Pt, [x, y, w, h]: Box): number => Math.hypot(Math.max(x - px, 0, px - (x + w)), Math.max(y - py, 0, py - (y + h)));
export function besideFailures(lens: Lens, where: string): string[] {
  const gap = pxFromBox(lens.at, lens.card.box);
  return gap >= lens.radius ? [] : [`${where}: the card of ${lens.block} comes within ${gap.toFixed(1)} px of the lens's middle, inside its ${lens.radius} px radius: it lies over the lens, not beside it`];
}
export function bytesFailures(lens: Lens | null, block: Block, where: string): string[] {
  if (!lens) return [`${where}: no card is open for ${block.id}, so no text to hold to its source bytes`];
  const shownBytes = new TextEncoder().encode(lens.card.text);
  const same = shownBytes.length === block.bytes.length && shownBytes.every((b, k) => b === block.bytes[k]);
  if (same) return [];
  let first = 0;
  while (first < shownBytes.length && first < block.bytes.length && shownBytes[first] === block.bytes[first]) first++;
  return [`${where}: the card of ${block.id} shows ${shownBytes.length} bytes, ${shown(lens.card.text, 90)}, not the block's ${block.bytes.length} source bytes, ${shown(block.text, 90)}; they part at byte ${first}`];
}

export interface Stop { focus: string | null; seen: Seen }
export function walkFailures(stops: readonly Stop[], order: readonly string[], key: string): string[] {
  const failures: string[] = [];
  if (stops.length !== order.length) failures.push(`${key}: ${stops.length} stops were read, want ${order.length}`);
  order.forEach((block, k) => {
    const stop = stops[k];
    const where = `${key} ${k + 1} of ${order.length}`;
    if (!stop) return;
    if (stop.focus !== block) failures.push(`${where}: the focus is on ${stop.focus ?? 'nothing'}, not on ${block}: the item ${ITEM}'s keyboard path misses it`);
    failures.push(...openedFailures(stop.seen, block, null, where));
  });
  return failures;
}

export function sampleFailures(seen: readonly Seen[], samples: readonly Sample[]): string[] {
  const failures: string[] = [];
  if (seen.length !== samples.length) failures.push(`${seen.length} frames were read for the ${samples.length} sampled points`);
  samples.forEach((s, k) => {
    const frame = seen[k];
    if (!frame) return;
    const where = `sample ${s.n} of ${samples.length}, the pointer at ${xy(s.at)} px, ${xy(s.texel, 1)} texels on the page, ${s.where}`;
    failures.push(...openedFailures(frame, s.block, s.block ? s.at : null, where));
  });
  return failures;
}

export interface AuditIssue { code: string; severity: string; ids: string[]; raw: JsonObject }
export interface AuditRow { result: string; issues: AuditIssue[]; raw: JsonObject }
export function auditRow(verdict: JsonObject, requirement: string): AuditRow | null {
  const rows = Array.isArray(verdict['requirements']) ? verdict['requirements'].filter(isObject) : [];
  const raw = rows.find((r) => r['id'] === requirement);
  if (!raw) return null;
  const issues = (Array.isArray(raw['issues']) ? raw['issues'] : []).filter(isObject).map((i): AuditIssue => ({
    code: String(i['code']), severity: String(i['severity']), ids: (Array.isArray(i['ids']) ? i['ids'] : []).filter((x): x is string => typeof x === 'string'), raw: i,
  }));
  return { result: String(raw['result']), issues, raw };
}
export const issueField = (issue: JsonObject, name: string): JsonValue | undefined =>
  (name in issue ? issue[name] : isObject(issue['actual']) ? issue['actual'][name] : undefined);
const namesItemOrBlock = (issue: AuditIssue, item: string): boolean => issue.ids.some((id) => id === item || id.startsWith(`${item}#`));
const rowLine = (row: AuditRow): string => `${row.result} ${shown(row.issues.map((i) => i.raw), 1200)}`;

export function unreadableFailures(row: AuditRow | null, item: string, size: { low: number; high: number }, minimum: number, what: string): string[] {
  if (!row) return [`${what} has no film.audit row in its verdict`];
  const failures: string[] = [];
  if (row.result !== 'FAIL') failures.push(`${what} is ${row.result}, not FAIL: the item ${item} draws under the look's minimum ${minimum} px on every frame: ${rowLine(row)}`);
  const naming = row.issues.filter((i) => i.severity === 'error' && i.ids.includes(item));
  if (!naming.length) return [...failures, `${what}: no film.audit error names the item ${item} in its ids: ${shown(row.issues.map((i) => i.raw), 1200)}`];
  const sizes = naming.map((i) => issueField(i.raw, 'size'));
  const held = sizes.some((s) => typeof s === 'number' && s >= size.low && s <= size.high && s < minimum);
  if (!held) {
    failures.push(`${what}: the error naming ${item} gives its size as ${shown(sizes)}, want a number of px from ${size.low.toFixed(2)} to ${size.high.toFixed(2)}, the ${TYPE.size} texel text as the frame shows it, under the minimum ${minimum}`);
  }
  return failures;
}
export function throughLensFailures(row: AuditRow | null, item: string, blocks: readonly string[], what: string): string[] {
  if (!row) return [`${what} has no film.audit row in its verdict`];
  const failures: string[] = [];
  if (row.result !== 'PASS') failures.push(`${what} is ${row.result}, not PASS: ${rowLine(row)}`);
  const raised = row.issues.filter((i) => i.severity === 'error' || i.severity === 'warning');
  if (raised.length) failures.push(`${what} raises ${raised.map((i) => i.code).join(', ')}: ${shown(raised.map((i) => i.raw), 1200)}`);
  const record = Array.isArray(row.raw['lens']) ? row.raw['lens'].filter(isObject) : null;
  if (!record) return [...failures, `${what}: the row holds no \`lens\` list, so nothing records the item ${item} as read through its lens (its members: ${Object.keys(row.raw).join(', ')})`];
  const entry = record.find((r) => r['item'] === item);
  if (!entry) return [...failures, `${what}: the row's \`lens\` list doesn't record the item ${item}: ${shown(record)}`];
  const read = Array.isArray(entry['blocks']) ? entry['blocks'].map(String) : [];
  if (read.join() !== blocks.join()) failures.push(`${what}: the record of ${item} lists the blocks ${shown(read)}, not its ${blocks.length} in reading order, ${shown(blocks)}`);
  return failures;
}
export function cardsFailFailures(row: AuditRow | null, item: string, what: string): string[] {
  if (!row) return [`${what} has no film.audit row in its verdict`];
  const failures: string[] = [];
  if (row.result !== 'FAIL') failures.push(`${what} is ${row.result}, not FAIL: ${rowLine(row)}`);
  if (!row.issues.some((i) => i.severity === 'error' && namesItemOrBlock(i, item))) failures.push(`${what}: no film.audit error names the item ${item} or a block of it: ${shown(row.issues.map((i) => i.raw), 1200)}`);
  return failures;
}

export interface Picture { width: number; height: number; rgba: Uint8Array }
export const pixel = (p: Picture, [x, y]: Pt): Rgb => {
  const o = (Math.min(p.height - 1, Math.max(0, Math.floor(y))) * p.width + Math.min(p.width - 1, Math.max(0, Math.floor(x)))) * 4;
  return [p.rgba[o]!, p.rgba[o + 1]!, p.rgba[o + 2]!];
};
export const codesApart = (a: Rgb, b: Rgb): number => Math.max(Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1]), Math.abs(a[2] - b[2]));
export const brightness = (c: Rgb): number => (c[0] + c[1] + c[2]) / 3;
export function meanAround(p: Picture, [x, y]: Pt, half: number): Rgb {
  const sum = [0, 0, 0];
  let n = 0;
  for (let j = -half; j <= half; j++) for (let i = -half; i <= half; i++) { const c = pixel(p, [x + i, y + j]); sum[0]! += c[0]; sum[1]! += c[1]; sum[2]! += c[2]; n++; }
  return [sum[0]! / n, sum[1]! / n, sum[2]! / n];
}
export interface Differing { count: number; first: Pt | null; worst: number }
export function differing(a: Picture, b: Picture, keep: (x: number, y: number) => boolean, tolerance: number): Differing {
  const out: Differing = { count: 0, first: null, worst: 0 };
  if (a.width !== b.width || a.height !== b.height) return { count: Infinity, first: [0, 0], worst: 255 };
  for (let y = 0; y < a.height; y++) {
    for (let x = 0; x < a.width; x++) {
      if (!keep(x, y)) continue;
      const o = (y * a.width + x) * 4;
      const off = Math.max(Math.abs(a.rgba[o]! - b.rgba[o]!), Math.abs(a.rgba[o + 1]! - b.rgba[o + 1]!), Math.abs(a.rgba[o + 2]! - b.rgba[o + 2]!));
      if (off <= tolerance) continue;
      out.count++;
      out.first ??= [x, y];
      out.worst = Math.max(out.worst, off);
    }
  }
  return out;
}
export const insideDisc = (centre: Pt, radius: number) => (x: number, y: number): boolean => Math.hypot(x + 0.5 - centre[0], y + 0.5 - centre[1]) <= radius;
export const insideBox = ([bx, by, bw, bh]: Box, grow = 0) => (x: number, y: number): boolean => x + 0.5 >= bx - grow && x + 0.5 <= bx + bw + grow && y + 0.5 >= by - grow && y + 0.5 <= by + bh + grow;
export function inkSpread(p: Picture, box: Box): number {
  let low = 255; let high = 0;
  const inside = insideBox(box, -2);
  for (let y = Math.max(0, Math.floor(box[1])); y < Math.min(p.height, Math.ceil(box[1] + box[3])); y++) {
    for (let x = Math.max(0, Math.floor(box[0])); x < Math.min(p.width, Math.ceil(box[0] + box[2])); x++) {
      if (!inside(x, y)) continue;
      const v = brightness(pixel(p, [x, y]));
      low = Math.min(low, v); high = Math.max(high, v);
    }
  }
  return high - low;
}
export function drawnFailures(before: Picture, live: Picture, lens: Lens, where: string): string[] {
  const failures: string[] = [];
  const card = differing(before, live, insideBox(lens.card.box, -2), 8);
  if (card.count < 40) failures.push(`${where}: inside the box its row gives the card of ${lens.block}, ${card.count} pixels differ from the frame drawn before the pointer came: no card is drawn there`);
  const spread = inkSpread(live, lens.card.box);
  if (spread < 80) failures.push(`${where}: the card of ${lens.block} holds no text against a ground: its pixels span ${spread.toFixed(0)} codes of brightness, want 80 or more`);
  const disc = differing(before, live, insideDisc(lens.at, lens.radius - 8), 8);
  if (disc.count < 40) failures.push(`${where}: inside the lens's disc at ${xy(lens.at)}, ${disc.count} pixels differ from the frame drawn before the pointer came: no lens is drawn there`);
  return failures;
}
export function sameFrameFailures(a: Picture, b: Picture, keep: (x: number, y: number) => boolean, what: string, named: string): string[] {
  const d = differing(a, b, keep, 2);
  if (d.count === 0) return [];
  return [`${what} differs from ${named} at ${d.count} pixels by up to ${d.worst} codes, the first at ${xy(d.first ?? [0, 0], 0)}`];
}
