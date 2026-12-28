import { createHash } from 'node:crypto';
import { deflateSync } from 'node:zlib';
import type { JsonObject } from '../1219/judges.ts';

export const sha256 = (bytes: Uint8Array): string => createHash('sha256').update(bytes).digest('hex');

export const CHECK = 'plan.overlay';
export const PASSES = ['plan', 'section'] as const;
export const CONTROLS = ['+x', '+x+z', '+z', '-x+z', '-x', '-x-z', '-z', '+x-z'] as const;

type P = [number, number];
const DPI = 300;
const SCALE = 100;
export const M_PER_PX = (0.0254 * SCALE) / DPI;
const PX_PER_M = 1 / M_PER_PX;
const STATED_PX_PER_M = 2835;
const LINE_PX = 2;

const add = (...ps: P[]): P => ps.reduce<P>((s, p) => [s[0] + p[0], s[1] + p[1]], [0, 0]);
const round3 = (p: P): P => [Math.round(p[0] * 1000) / 1000, Math.round(p[1] * 1000) / 1000];

function segmentDistance(c: P, a: P, b: P): number {
  const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
  const len2 = dx * dx + dy * dy;
  const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((c[0] - a[0]) * dx + (c[1] - a[1]) * dy) / len2));
  return Math.hypot(c[0] - a[0] - t * dx, c[1] - a[1] - t * dy);
}

const CRC = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
function chunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'latin1'), data]);
  let c = 0xffffffff; for (const x of body) c = CRC[(c ^ x) & 0xff]! ^ (c >>> 8);
  const crc = Buffer.alloc(4); crc.writeUInt32BE((c ^ 0xffffffff) >>> 0);
  return Buffer.concat([len, body, crc]);
}

class Sheet {
  readonly gray: Uint8Array;
  readonly width: number;
  readonly height: number;
  readonly origin: P;
  constructor(width: number, height: number, origin: P) {
    this.width = width; this.height = height; this.origin = origin;
    this.gray = new Uint8Array(width * height).fill(255);
  }
  px(p: P): P { return [this.origin[0] + p[0] * PX_PER_M, this.origin[1] + p[1] * PX_PER_M]; }
  planAt(i: number, j: number): P { return [(i + 0.5 - this.origin[0]) * M_PER_PX, (j + 0.5 - this.origin[1]) * M_PER_PX]; }
  inkWhere(test: (p: P) => boolean): void {
    for (let j = 0; j < this.height; j++) for (let i = 0; i < this.width; i++) if (test(this.planAt(i, j))) this.gray[j * this.width + i] = 0;
  }
  stroke(a: P, b: P): void {
    const [pa, pb] = [this.px(a), this.px(b)];
    const r = LINE_PX / 2;
    const i0 = Math.max(0, Math.floor(Math.min(pa[0], pb[0]) - r - 1)); const i1 = Math.min(this.width - 1, Math.ceil(Math.max(pa[0], pb[0]) + r + 1));
    const j0 = Math.max(0, Math.floor(Math.min(pa[1], pb[1]) - r - 1)); const j1 = Math.min(this.height - 1, Math.ceil(Math.max(pa[1], pb[1]) + r + 1));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) if (segmentDistance([i + 0.5, j + 0.5], pa, pb) <= r) this.gray[j * this.width + i] = 0;
  }
  arc(centre: P, radius: number, from: number, to: number): void {
    const at = (k: number): P => { const t = from + ((to - from) * k) / 90; return [centre[0] + radius * Math.cos(t), centre[1] + radius * Math.sin(t)]; };
    for (let k = 0; k < 90; k++) this.stroke(at(k), at(k + 1));
  }
  outline(inside: (p: P) => boolean): void {
    const mask = new Uint8Array(this.width * this.height);
    for (let j = 0; j < this.height; j++) for (let i = 0; i < this.width; i++) mask[j * this.width + i] = inside(this.planAt(i, j)) ? 1 : 0;
    for (let j = 1; j < this.height - 1; j++) for (let i = 1; i < this.width - 1; i++) {
      const k = j * this.width + i;
      if (mask[k] !== mask[k - 1] || mask[k] !== mask[k + 1] || mask[k] !== mask[k - this.width] || mask[k] !== mask[k + this.width]) this.gray[k] = 0;
    }
  }
  png(): Buffer {
    const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(this.width, 0); ihdr.writeUInt32BE(this.height, 4); ihdr[8] = 8; ihdr[9] = 0;
    const phys = Buffer.alloc(9); phys.writeUInt32BE(STATED_PX_PER_M, 0); phys.writeUInt32BE(STATED_PX_PER_M, 4); phys[8] = 1;
    const raw = Buffer.alloc((this.width + 1) * this.height);
    for (let j = 0; j < this.height; j++) raw.set(this.gray.subarray(j * this.width, (j + 1) * this.width), j * (this.width + 1) + 1);
    return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('pHYs', phys), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
  }
}

const SEGMENTS: Record<string, string> = { '0': 'abcdef', '5': 'afgcd' };
function printed(s: Sheet, text: string, centreX: number, base: number): void {
  const [w, h, gap] = [0.16, 0.3, 0.08];
  const advance = (ch: string): number => (ch === '.' ? 0.06 : w) + gap;
  let x = centreX - [...text].reduce((sum, ch) => sum + advance(ch), -gap) / 2;
  for (const ch of text) {
    if (ch === '.') s.stroke([x + 0.03, base - 0.01], [x + 0.03, base]);
    else {
      const [top, mid, right] = [base - h, base - h / 2, x + w];
      const seg: Record<string, [P, P]> = {
        a: [[x, top], [right, top]], b: [[right, top], [right, mid]], c: [[right, mid], [right, base]], d: [[x, base], [right, base]],
        e: [[x, mid], [x, base]], f: [[x, top], [x, mid]], g: [[x, mid], [right, mid]],
      };
      for (const k of SEGMENTS[ch]!) s.stroke(...seg[k]!);
    }
    x += advance(ch);
  }
}

interface Wall { a: P; b: P }
interface Door { wall: string; at: number; width: number; hinge: P; leaf: P; swing: [number, number] }
const THICKNESS = 0.2;
export const CEILING = 2.7;
const DOOR_HEIGHT = 2.1;
export const WALLS: Record<string, Wall> = {
  north: { a: [0, 0], b: [9, 0] },
  east: { a: [9, 0], b: [9, 4] },
  south: { a: [9, 4], b: [0, 4] },
  west: { a: [0, 4], b: [0, 0] },
  partition: { a: [5, 0], b: [5, 4] },
};
export const DOORS: Record<string, Door> = {
  'front-door': { wall: 'west', at: 2, width: 0.9, hinge: [0.1, 1.55], leaf: [1, 1.55], swing: [Math.PI / 2, 0] },
  'inner-door': { wall: 'partition', at: 2, width: 0.8, hinge: [5.1, 2.4], leaf: [5.9, 2.4], swing: [-Math.PI / 2, 0] },
};
export const MOVED_WALL = 'partition';
export const FARTHEST_WALL = 'east';
export const LEVEL = 'ground';
export const CEILING_PATH = `items/${LEVEL}/params/height`;
export const SHEET = 'sheet';
export const CHECKED = [...Object.keys(WALLS), ...Object.keys(DOORS)];

function inWalls(p: P): boolean {
  return Object.entries(WALLS).some(([id, w]) => {
    const len = Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1]);
    const d: P = [(w.b[0] - w.a[0]) / len, (w.b[1] - w.a[1]) / len];
    const v: P = [p[0] - w.a[0], p[1] - w.a[1]];
    const s = v[0] * d[0] + v[1] * d[1];
    const r = -v[0] * d[1] + v[1] * d[0];
    if (s < -THICKNESS / 2 || s > len + THICKNESS / 2 || Math.abs(r) > THICKNESS / 2) return false;
    return !Object.values(DOORS).some((o) => o.wall === id && Math.abs(s - o.at) < o.width / 2);
  });
}

export interface DrawnSheet { png: Buffer; sha: string; origin: P; calibrate: JsonObject }
const DIMENSION: [P, P] = [[0, -1], [5, -1]];
export const PRINTED_LENGTH = 5;
let plan: DrawnSheet | undefined;
export function planSheet(): DrawnSheet {
  if (plan) return plan;
  const s = new Sheet(1500, 1000, [200, 300]);
  s.outline(inWalls);
  for (const o of Object.values(DOORS)) { s.stroke(o.hinge, o.leaf); s.arc(o.hinge, o.width, o.swing[0], o.swing[1]); }
  s.stroke(DIMENSION[0], DIMENSION[1]);
  for (const [x] of DIMENSION) { s.stroke([x, -0.25], [x, -1.15]); s.stroke([x - 0.07, -0.93], [x + 0.07, -1.07]); }
  printed(s, '5.000', 2.5, -1.12);
  const png = s.png();
  plan = { png, sha: sha256(png), origin: s.origin, calibrate: { a: round3(s.px(DIMENSION[0])), b: round3(s.px(DIMENSION[1])), length: PRINTED_LENGTH } };
  return plan;
}

const HATCH: [P, P] = [[0, 0], [12, 8]];
const HATCH_SPACING = 0.1;
const BAR: [P, P] = [[0, -1.3], [5, -1.3]];
export const ON_HATCH: P = [1.5, 1.5];
let landscape: DrawnSheet | undefined;
export function landscapeSheet(): DrawnSheet {
  if (landscape) return landscape;
  const s = new Sheet(1800, 1400, [180, 250]);
  const inHatch = (p: P): boolean => p[0] >= HATCH[0][0] && p[0] <= HATCH[1][0] && p[1] >= HATCH[0][1] && p[1] <= HATCH[1][1];
  s.inkWhere((p) => {
    if (!inHatch(p)) return false;
    const f = ((p[0] + p[1]) / Math.SQRT2) % HATCH_SPACING;
    return Math.min(f, HATCH_SPACING - f) <= M_PER_PX;
  });
  const [[x0, z0], [x1, z1]] = HATCH;
  for (const [a, b] of [[[x0, z0], [x1, z0]], [[x1, z0], [x1, z1]], [[x1, z1], [x0, z1]], [[x0, z1], [x0, z0]]] as [P, P][]) s.stroke(a, b);
  const [top, bottom] = [BAR[0][1] - 0.1, BAR[0][1] + 0.1];
  for (const [a, b] of [[[0, top], [5, top]], [[5, top], [5, bottom]], [[5, bottom], [0, bottom]], [[0, bottom], [0, top]]] as [P, P][]) s.stroke(a, b);
  s.inkWhere((p) => p[0] >= 0 && p[0] <= 5 && p[1] >= top && p[1] <= bottom && Math.floor(p[0]) % 2 === 0);
  const png = s.png();
  landscape = { png, sha: sha256(png), origin: s.origin, calibrate: { bar: [round3(s.px(BAR[0])), round3(s.px(BAR[1]))], length: PRINTED_LENGTH } };
  return landscape;
}

const LICENSE: JsonObject = { id: 'CC0-1.0', terms: 'Public domain dedication.', shareable: true, credit: 'Drawn by the #1260 acceptance tests at test time.' };
const ulid = (prefix: string, n: number): string => `${prefix}${String(n).padStart(26 - prefix.length, '0')}`;
export const docId = (n: number): string => ulid('01JB1260D', n);
export const claimId = (n: number): string => `claim:${ulid('01JB1260C', n)}`;
export const reqId = (n: number): string => `req:${ulid('01JB1260Q', n)}`;

export interface Build { on?: 'plan' | 'landscape'; move?: P; moveOne?: { wall: string; by: P }; doors?: boolean }
export function planDoc(o: Build = {}): JsonObject {
  const sheet = o.on === 'landscape' ? landscapeSheet() : planSheet();
  const at = (p: P, id: string): P => add(p, o.move ?? [0, 0], o.moveOne?.wall === id ? o.moveOne.by : [0, 0]);
  const items: Record<string, JsonObject> = {
    [LEVEL]: { kind: 'arch.level@1', params: { elevation: 0, height: CEILING }, certainty: { kind: 'inferred' } },
    [SHEET]: { kind: 'plan.sheet@1', params: { image: sheet.sha, license: LICENSE, calibrate: sheet.calibrate, origin: [...sheet.origin], level: LEVEL } },
  };
  for (const [id, w] of Object.entries(WALLS)) items[id] = { kind: 'arch.wall@1', params: { a: at(w.a, id), b: at(w.b, id), thickness: THICKNESS, height: CEILING } };
  if (o.doors !== false) for (const [id, d] of Object.entries(DOORS)) {
    items[id] = { kind: 'arch.opening@1', parent: d.wall, params: { wall: d.wall, type: 'door', at_along: d.at, width: d.width, height: DOOR_HEIGHT, sill: 0 } };
  }
  const title = o.on === 'landscape' ? 'A two-room house stood on the hatch of a landscape sheet' : 'A two-room house built from its plan sheet';
  return {
    format: 1, profile: 'scene', title, description: `${title}: a #1260 acceptance fixture.`, size: [640, 480],
    requires: { modules: { scene3d: '^1', building: '^1' } },
    assets: { [o.on === 'landscape' ? 'landscape-sheet' : 'plan-sheet']: { sha256: sheet.sha, license: LICENSE } },
    items: Object.fromEntries(Object.entries(items).map(([id, item], k) => [id, { id, name: id, order: `a${String(k).padStart(4, '0')}`, ...item }])),
  };
}
export const ON_HATCH_BUILD: Build = { on: 'landscape', move: ON_HATCH, doors: false };
export const overlayCheck = (items: readonly string[] = CHECKED, brief: JsonObject = {}): JsonObject => ({ kind: CHECK, sheet: SHEET, items: [...items], ...brief });

