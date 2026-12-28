import { createHash } from 'node:crypto';
import { deflateSync } from 'node:zlib';
import { BLENDS, compose, type Blend, type Node, type Rgba } from './compose.ts';

export type Pixels = (x: number, y: number) => Rgba | null;
export interface Image { x: number; y: number; w: number; h: number; data: Buffer; opacity?: number }
export interface Link { link: number }
export type Cel = Image | Link;
export interface Layer {
  name: string;
  kind: 'image' | 'group' | 'tile';
  level: number;
  visible: boolean;
  reference?: boolean;
  background?: boolean;
  blend: number;
  opacity: number;
  cels: (Cel | null)[];
  userData?: string;
}
export interface Sprite {
  name: string;
  width: number;
  height: number;
  depth: 8 | 32;
  flags: number;
  transparent: number;
  ratio: [number, number];
  palette?: Rgba[];
  durations: number[];
  layers: Layer[];
  profile?: Buffer;
  tileset?: { tile: number; tiles: Rgba[] };
}
export interface Probe { n: number; x: number; y: number }

export const sha256 = (b: Uint8Array | string): string => createHash('sha256').update(b).digest('hex');
export const OPACITY_VALID = 1;
export const GROUPS_COMPOSITE = 2;
export const MULTIPLY = BLENDS.indexOf('multiply');
export const TAG = 'idle';

function rect(x: number, y: number, w: number, h: number, color: Rgba): Image {
  const data = Buffer.alloc(w * h * 4);
  for (let i = 0; i < w * h; i++) data.set(color, i * 4);
  return { x, y, w, h, data };
}
function indexed(x: number, y: number, w: number, h: number, index: (x: number, y: number) => number): Image {
  const data = Buffer.alloc(w * h);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) data[j * w + i] = index(i, j);
  return { x, y, w, h, data };
}
const image = (name: string, cels: (Cel | null)[], more: Partial<Layer> = {}): Layer => ({ name, kind: 'image', level: 0, visible: true, blend: 0, opacity: 255, cels, ...more });

export const COLORS = {
  base: [200, 160, 80, 255] as Rgba,
  hidden: [20, 40, 220, 255] as Rgba,
  half: [40, 120, 220, 255] as Rgba,
  mul: [128, 200, 64, 255] as Rgba,
  guide: [250, 0, 250, 255] as Rgba,
};
export const HALF_OPACITY = 128;
export const SHADE_OPACITY = 204;

export function stack(flags: number, name = 'stack'): Sprite {
  return {
    name, width: 16, height: 16, depth: 32, flags, transparent: 0, ratio: [1, 1], durations: [100],
    layers: [
      image('base', [rect(0, 0, 16, 16, COLORS.base)]),
      image('hidden', [rect(0, 0, 4, 4, COLORS.hidden)], { visible: false }),
      image('half', [rect(4, 0, 8, 16, COLORS.half)], { opacity: HALF_OPACITY }),
      { name: 'shade', kind: 'group', level: 0, visible: true, blend: 0, opacity: SHADE_OPACITY, cels: [null] },
      image('mul', [rect(8, 0, 8, 16, COLORS.mul)], { level: 1, blend: MULTIPLY }),
      image('guide', [rect(4, 8, 4, 8, COLORS.guide)], { reference: true }),
    ],
  };
}
export const STACK = stack(OPACITY_VALID | GROUPS_COMPOSITE);
export const STACK_GROUPS_APART = stack(OPACITY_VALID, 'stack-groups-apart');
export const STACK_NO_OPACITY = stack(0, 'stack-no-opacity');
export const PROBES: Probe[] = [{ n: 1, x: 1, y: 1 }, { n: 2, x: 5, y: 2 }, { n: 3, x: 13, y: 2 }, { n: 4, x: 5, y: 12 }];
export const IMAGE_LAYERS = ['base', 'half', 'shade/mul'];

export const LINKED: Sprite = {
  name: 'linked', width: 16, height: 16, depth: 32, flags: OPACITY_VALID | GROUPS_COMPOSITE, transparent: 0, ratio: [1, 1], durations: [100, 100, 100],
  layers: [image('art', [rect(2, 3, 9, 7, [180, 60, 90, 255]), { link: 0 }, rect(5, 4, 7, 9, [60, 180, 90, 255])])],
};
export const LINKED_ASSETS = 2;

export const PALETTE16: Rgba[] = [
  [16, 20, 24, 255], [43, 47, 58, 255], [79, 85, 99, 255], [230, 40, 160, 255],
  [232, 230, 223, 255], [107, 45, 42, 255], [184, 69, 59, 255], [229, 138, 78, 255],
  [242, 207, 107, 255], [61, 107, 52, 255], [116, 168, 74, 255], [46, 79, 134, 255],
  [79, 140, 207, 255], [140, 211, 232, 255], [122, 79, 143, 255], [201, 138, 107, 255],
];
export const TRANSPARENT_INDEX = 3;
export const bgIndex = (x: number, y: number): number => (x === y ? TRANSPARENT_INDEX : (x + y) % 2 ? 5 : 6);
const TOP_AT = [4, 4] as const;
const topIndex = (x: number, y: number): number => ((x + 2 * y) % 5 === 1 ? TRANSPARENT_INDEX : (x + y) % 2 ? 9 : 12);
export const INDEXED: Sprite = {
  name: 'indexed', width: 16, height: 16, depth: 8, flags: OPACITY_VALID | GROUPS_COMPOSITE, transparent: TRANSPARENT_INDEX, ratio: [1, 1], durations: [100, 100],
  palette: PALETTE16,
  layers: [
    image('background', [indexed(0, 0, 16, 16, bgIndex), indexed(0, 0, 16, 16, bgIndex)], { background: true }),
    image('top', [indexed(TOP_AT[0], TOP_AT[1], 8, 8, topIndex), indexed(TOP_AT[0] + 2, TOP_AT[1], 8, 8, topIndex)]),
  ],
};
export const hex = (c: Rgba): string => `#${c.slice(0, 3).map((v) => v.toString(16).padStart(2, '0')).join('')}`;

export function firstTopClearOverColor(s: Sprite, f: number): [number, number] {
  const top = s.layers[1]!.cels[f] as Image;
  for (let y = 0; y < s.height; y++) for (let x = 0; x < s.width; x++) {
    const [i, j] = [x - top.x, y - top.y];
    if (i < 0 || j < 0 || i >= top.w || j >= top.h) continue;
    if (top.data[j * top.w + i] === TRANSPARENT_INDEX && bgIndex(x, y) !== TRANSPARENT_INDEX) return [x, y];
  }
  throw Error('the indexed fixture has no index-3 pixel of the upper layer over a colored background pixel');
}

const ICC_NAME = 'Display P3 (not sRGB)';
function iccProfile(): Buffer {
  const desc = Buffer.alloc(12 + ICC_NAME.length + 1 + 4 + 4 + 2 + 1 + 67);
  desc.write('desc', 0, 'ascii');
  desc.writeUInt32BE(ICC_NAME.length + 1, 8);
  desc.write(ICC_NAME, 12, 'ascii');
  const tagAt = 128 + 4 + 12;
  const size = tagAt + desc.length;
  const head = Buffer.alloc(128);
  head.writeUInt32BE(size, 0);
  head.write('none', 4, 'ascii');
  head.writeUInt32BE(0x02100000, 8);
  head.write('mntr', 12, 'ascii');
  head.write('RGB ', 16, 'ascii');
  head.write('XYZ ', 20, 'ascii');
  head.write('acsp', 36, 'ascii');
  head.writeInt32BE(0xf6d6, 68);
  head.writeInt32BE(0x10000, 72);
  head.writeInt32BE(0xd32d, 76);
  const table = Buffer.alloc(16);
  table.writeUInt32BE(1, 0);
  table.write('desc', 4, 'ascii');
  table.writeUInt32BE(tagAt, 8);
  table.writeUInt32BE(desc.length, 12);
  return Buffer.concat([head, table, desc]);
}
export const DROPPING: Sprite = {
  name: 'dropping', width: 16, height: 16, depth: 32, flags: OPACITY_VALID | GROUPS_COMPOSITE, transparent: 0, ratio: [1, 1], durations: [100],
  profile: iccProfile(),
  tileset: { tile: 8, tiles: [[0, 0, 0, 0], [90, 200, 40, 255]] },
  layers: [
    image('sky', [rect(0, 0, 16, 16, [30, 60, 120, 255])]),
    { name: 'ground', kind: 'tile', level: 0, visible: true, blend: 0, opacity: 255, cels: [{ x: 0, y: 8, w: 2, h: 1, data: Buffer.from([1, 0, 0, 0, 1, 0, 0, 0]) }] },
    image('art', [rect(4, 4, 8, 8, [220, 180, 40, 255])], { userData: 'author: the 2378 suite' }),
  ],
};
export const DROPPED_LAYER = { tile: 'ground', userData: 'art' };
export const WIDE: Sprite = { ...LINKED, name: 'wide', ratio: [2, 1], durations: [100], layers: [image('art', [rect(2, 3, 9, 7, [180, 60, 90, 255])])] };

class Out {
  private parts: Buffer[] = [];
  u8(v: number): this { const b = Buffer.alloc(1); b.writeUInt8(v); this.parts.push(b); return this; }
  u16(v: number): this { const b = Buffer.alloc(2); b.writeUInt16LE(v); this.parts.push(b); return this; }
  i16(v: number): this { const b = Buffer.alloc(2); b.writeInt16LE(v); this.parts.push(b); return this; }
  u32(v: number): this { const b = Buffer.alloc(4); b.writeUInt32LE(v >>> 0); this.parts.push(b); return this; }
  zeros(n: number): this { this.parts.push(Buffer.alloc(n)); return this; }
  bytes(b: Buffer): this { this.parts.push(b); return this; }
  str(s: string): this { const b = Buffer.from(s, 'utf8'); return this.u16(b.length).bytes(b); }
  done(): Buffer { return Buffer.concat(this.parts); }
}
const chunk = (type: number, body: Buffer): Buffer => new Out().u32(body.length + 6).u16(type).bytes(body).done();
const zip = (b: Buffer): Buffer => deflateSync(b, { level: 0 });

function layerChunk(l: Layer): Buffer {
  const flags = (l.visible ? 1 : 0) | 2 | (l.background ? 8 : 0) | (l.reference ? 64 : 0);
  const type = { image: 0, group: 1, tile: 2 }[l.kind];
  const o = new Out().u16(flags).u16(type).u16(l.level).u16(0).u16(0).u16(l.blend).u8(l.opacity).zeros(3).str(l.name);
  if (l.kind === 'tile') o.u32(0);
  return chunk(0x2004, o.done());
}
function celChunk(index: number, l: Layer, c: Cel): Buffer {
  if ('link' in c) return chunk(0x2005, new Out().u16(index).i16(0).i16(0).u8(255).u16(1).i16(0).zeros(5).u16(c.link).done());
  const head = new Out().u16(index).i16(c.x).i16(c.y).u8(c.opacity ?? 255);
  if (l.kind === 'tile') return chunk(0x2005, head.u16(3).i16(0).zeros(5).u16(c.w).u16(c.h).u16(32).u32(0x1fffffff).u32(0x20000000).u32(0x40000000).u32(0x80000000).zeros(10).bytes(zip(c.data)).done());
  return chunk(0x2005, head.u16(2).i16(0).zeros(5).u16(c.w).u16(c.h).bytes(zip(c.data)).done());
}
function paletteChunk(p: Rgba[]): Buffer {
  const o = new Out().u32(p.length).u32(0).u32(p.length - 1).zeros(8);
  for (const c of p) o.u16(0).u8(c[0]).u8(c[1]).u8(c[2]).u8(c[3]);
  return chunk(0x2019, o.done());
}
function tilesetChunk(t: { tile: number; tiles: Rgba[] }): Buffer {
  const px = Buffer.concat(t.tiles.map((c) => rect(0, 0, t.tile, t.tile, c).data));
  const z = zip(px);
  return chunk(0x2023, new Out().u32(0).u32(2).u32(t.tiles.length).u16(t.tile).u16(t.tile).i16(1).zeros(14).str('ground tiles').u32(z.length).bytes(z).done());
}
const profileChunk = (icc: Buffer): Buffer => chunk(0x2007, new Out().u16(2).u16(0).u32(0).zeros(8).u32(icc.length).bytes(icc).done());
const tagsChunk = (s: Sprite): Buffer => chunk(0x2018, new Out().u16(1).zeros(8).u16(0).u16(s.durations.length - 1).u8(0).u16(0).zeros(6).zeros(4).str(TAG).done());
const userDataChunk = (text: string): Buffer => chunk(0x2020, new Out().u32(1).str(text).done());

export function aseprite(s: Sprite): Buffer {
  const frames = s.durations.map((ms, f) => {
    const chunks: Buffer[] = [];
    if (f === 0) {
      if (s.profile) chunks.push(profileChunk(s.profile));
      if (s.palette) chunks.push(paletteChunk(s.palette));
      if (s.tileset) chunks.push(tilesetChunk(s.tileset));
      for (const l of s.layers) {
        chunks.push(layerChunk(l));
        if (l.userData !== undefined) chunks.push(userDataChunk(l.userData));
      }
      chunks.push(tagsChunk(s));
    }
    s.layers.forEach((l, i) => { const c = l.cels[f]; if (c) chunks.push(celChunk(i, l, c)); });
    const body = Buffer.concat(chunks);
    const head = new Out().u32(16 + body.length).u16(0xf1fa).u16(Math.min(chunks.length, 0xffff)).u16(ms).zeros(2).u32(chunks.length).done();
    return Buffer.concat([head, body]);
  });
  const body = Buffer.concat(frames);
  const colors = s.palette?.length ?? 0;
  const header = new Out()
    .u32(128 + body.length).u16(0xa5e0).u16(s.durations.length).u16(s.width).u16(s.height).u16(s.depth).u32(s.flags).u16(100).u32(0).u32(0)
    .u8(s.transparent).zeros(3).u16(colors).u8(s.ratio[0]).u8(s.ratio[1]).i16(0).i16(0).u16(16).u16(16).zeros(84).done();
  return Buffer.concat([header, body]);
}

function celOf(s: Sprite, l: Layer, f: number): Image | null {
  let c = l.cels[f] ?? null;
  for (let hops = 0; c && 'link' in c && hops < s.durations.length; hops++) c = l.cels[c.link] ?? null;
  return c && !('link' in c) ? c : null;
}
function pixelsOf(s: Sprite, l: Layer, f: number): Pixels {
  const c = celOf(s, l, f);
  return (x, y) => {
    if (!c) return null;
    const [i, j] = [x - c.x, y - c.y];
    if (i < 0 || j < 0 || i >= c.w || j >= c.h) return null;
    if (s.depth === 32) return [...c.data.subarray((j * c.w + i) * 4, (j * c.w + i) * 4 + 4)] as Rgba;
    const v = c.data[j * c.w + i]!;
    if (v === s.transparent && !l.background) return null;
    return s.palette![v] ?? null;
  };
}
const pathOf = (s: Sprite, k: number): string => {
  const names = [s.layers[k]!.name];
  let level = s.layers[k]!.level;
  for (let i = k - 1; i >= 0 && level > 0; i--) if (s.layers[i]!.level === level - 1) { names.unshift(s.layers[i]!.name); level -= 1; }
  return names.join('/');
};
const blendOf = (code: number): Blend => BLENDS[code] ?? 'normal';

function mergeTree(s: Sprite, f: number): Node[] {
  const opacityOf = (l: Layer): number => (s.flags & OPACITY_VALID ? l.opacity / 255 : 1);
  const root: Node[] = [];
  const stackAt: { level: number; into: Node[] | null }[] = [{ level: -1, into: root }];
  s.layers.forEach((l, k) => {
    while (stackAt.length > 1 && stackAt[stackAt.length - 1]!.level >= l.level) stackAt.pop();
    const into = stackAt[stackAt.length - 1]!.into;
    const left = !into || !l.visible || l.reference === true || l.kind === 'tile';
    if (l.kind === 'group') {
      if (left) { stackAt.push({ level: l.level, into: null }); return; }
      if (s.flags & GROUPS_COMPOSITE) {
        const g: Node = { kind: 'group', name: pathOf(s, k), opacity: opacityOf(l), blend: blendOf(l.blend), children: [] };
        into.push(g);
        stackAt.push({ level: l.level, into: g.children });
      } else stackAt.push({ level: l.level, into });
      return;
    }
    if (left) return;
    const cel = celOf(s, l, f);
    into.push({ kind: 'image', name: pathOf(s, k), opacity: opacityOf(l) * ((cel?.opacity ?? 255) / 255), blend: blendOf(l.blend), at: pixelsOf(s, l, f) });
  });
  return root;
}
export const mergeExpected = (s: Sprite, f: number): Float64Array => compose(mergeTree(s, f), s.width, s.height);

export function layersAt(s: Sprite, x: number, y: number): string[] {
  const out: string[] = [];
  s.layers.forEach((l, k) => {
    if (l.kind !== 'image' || !pixelsOf(s, l, 0)(x, y)) return;
    const said = [!l.visible && 'hidden', l.reference && 'reference', l.opacity !== 255 && `${Math.round((l.opacity / 255) * 100)}%`, l.blend && blendOf(l.blend)];
    const parent = l.level > 0 ? s.layers.slice(0, k).reverse().find((p) => p.level === l.level - 1) : undefined;
    if (parent) said.push(`in ${parent.name} at ${Math.round((parent.opacity / 255) * 100)}%`);
    const words = said.filter((w): w is string => typeof w === 'string' && w !== '');
    out.push(`${pathOf(s, k)}${words.length ? ` (${words.join(', ')})` : ''}`);
  });
  return out;
}
