import { createHash } from 'node:crypto';
import { deflateSync } from 'node:zlib';

export type Rgba = [number, number, number, number];
export type Direction = 'forward' | 'reverse' | 'pingpong' | 'pingpong_reverse';
export interface Box { x: number; y: number; w: number; h: number }
export interface Key { frame: number; box: Box; center?: Box; pivot?: { x: number; y: number } }
export interface Slice { name: string; keys: Key[] }
export interface Tag { name: string; from: number; to: number; direction: Direction; repeat: number }
export interface Rect { x: number; y: number; w: number; h: number; color: Rgba }
export interface Sprite { name: string; width: number; height: number; durations: number[]; layers: { name: string; cels: Rect[][] }[]; tags: Tag[]; slices: Slice[] }

export const sha256 = (b: Uint8Array | string): string => createHash('sha256').update(b).digest('hex');

const DIRECTION_BYTE: Record<Direction, number> = { forward: 0, reverse: 1, pingpong: 2, pingpong_reverse: 3 };

export const WALK: Sprite = {
  name: 'walk',
  width: 16,
  height: 16,
  durations: [100, 150, 200, 250],
  layers: [
    {
      name: 'body',
      cels: [0, 1, 2, 3].map((k) => [{ x: 3 + k, y: 2, w: 6, h: 11, color: [40 + 50 * k, 90, 160, 255] as Rgba }]),
    },
    {
      name: 'shadow',
      cels: [0, 1, 2, 3].map((k) => [{ x: 2, y: 14, w: 8 + k, h: 2, color: [20, 20 + 30 * k, 30, 255] as Rgba }]),
    },
  ],
  tags: [
    { name: 'ahead', from: 0, to: 3, direction: 'forward', repeat: 0 },
    { name: 'back', from: 0, to: 3, direction: 'reverse', repeat: 0 },
    { name: 'sway', from: 0, to: 3, direction: 'pingpong', repeat: 0 },
    { name: 'bounce', from: 0, to: 2, direction: 'pingpong', repeat: 3 },
  ],
  slices: [
    { name: 'hit', keys: [{ frame: 0, box: { x: 2, y: 3, w: 10, h: 12 } }, { frame: 2, box: { x: 4, y: 2, w: 9, h: 13 } }] },
    { name: 'flash', keys: [{ frame: 0, box: { x: 1, y: 1, w: 4, h: 4 } }, { frame: 1, box: { x: 0, y: 0, w: 0, h: 0 } }] },
    { name: 'feet', keys: [{ frame: 0, box: { x: 2, y: 1, w: 10, h: 15 }, pivot: { x: 6, y: 14 } }] },
  ],
};

export const PANEL: Sprite = {
  name: 'panel',
  width: 32,
  height: 32,
  durations: [100],
  layers: [
    { name: 'frame', cels: [[{ x: 4, y: 4, w: 24, h: 24, color: [200, 170, 90, 255] }]] },
    { name: 'inside', cels: [[{ x: 12, y: 12, w: 8, h: 8, color: [60, 50, 40, 255] }]] },
  ],
  tags: [{ name: 'still', from: 0, to: 0, direction: 'forward', repeat: 0 }],
  slices: [{ name: 'panel', keys: [{ frame: 0, box: { x: 4, y: 4, w: 24, h: 24 }, center: { x: 8, y: 8, w: 8, h: 8 } }] }],
};

class Out {
  private parts: Buffer[] = [];
  u8(v: number): this { const b = Buffer.alloc(1); b.writeUInt8(v); this.parts.push(b); return this; }
  u16(v: number): this { const b = Buffer.alloc(2); b.writeUInt16LE(v); this.parts.push(b); return this; }
  i16(v: number): this { const b = Buffer.alloc(2); b.writeInt16LE(v); this.parts.push(b); return this; }
  u32(v: number): this { const b = Buffer.alloc(4); b.writeUInt32LE(v); this.parts.push(b); return this; }
  i32(v: number): this { const b = Buffer.alloc(4); b.writeInt32LE(v); this.parts.push(b); return this; }
  zeros(n: number): this { this.parts.push(Buffer.alloc(n)); return this; }
  bytes(b: Buffer): this { this.parts.push(b); return this; }
  str(s: string): this { const b = Buffer.from(s, 'utf8'); return this.u16(b.length).bytes(b); }
  done(): Buffer { return Buffer.concat(this.parts); }
}

const chunk = (type: number, body: Buffer): Buffer => new Out().u32(body.length + 6).u16(type).bytes(body).done();

function layerChunk(name: string): Buffer {
  return chunk(0x2004, new Out().u16(3).u16(0).u16(0).u16(0).u16(0).u16(0).u8(255).zeros(3).str(name).done());
}

function celPixels(r: Rect): Buffer {
  const px = Buffer.alloc(r.w * r.h * 4);
  for (let i = 0; i < r.w * r.h; i++) px.set(r.color, i * 4);
  return px;
}

function celChunk(layer: number, r: Rect): Buffer {
  return chunk(0x2005, new Out().u16(layer).i16(r.x).i16(r.y).u8(255).u16(2).i16(0).zeros(5).u16(r.w).u16(r.h).bytes(deflateSync(celPixels(r), { level: 0 })).done());
}

function tagsChunk(tags: Tag[]): Buffer {
  const o = new Out().u16(tags.length).zeros(8);
  for (const t of tags) o.u16(t.from).u16(t.to).u8(DIRECTION_BYTE[t.direction]).u16(t.repeat).zeros(6).u8(0).u8(0).u8(0).u8(0).str(t.name);
  return chunk(0x2018, o.done());
}

function sliceChunk(s: Slice): Buffer {
  const nine = s.keys.some((k) => k.center);
  const pivot = s.keys.some((k) => k.pivot);
  const o = new Out().u32(s.keys.length).u32((nine ? 1 : 0) | (pivot ? 2 : 0)).u32(0).str(s.name);
  for (const k of s.keys) {
    o.u32(k.frame).i32(k.box.x).i32(k.box.y).u32(k.box.w).u32(k.box.h);
    if (nine) { const c = k.center ?? { x: 0, y: 0, w: 0, h: 0 }; o.i32(c.x).i32(c.y).u32(c.w).u32(c.h); }
    if (pivot) { const p = k.pivot ?? { x: 0, y: 0 }; o.i32(p.x).i32(p.y); }
  }
  return chunk(0x2022, o.done());
}

export function aseprite(s: Sprite): Buffer {
  const frames = s.durations.map((ms, f) => {
    const chunks: Buffer[] = [];
    if (f === 0) {
      chunks.push(...s.layers.map((l) => layerChunk(l.name)));
      chunks.push(tagsChunk(s.tags));
      chunks.push(...s.slices.map(sliceChunk));
    }
    s.layers.forEach((l, i) => { for (const r of l.cels[f] ?? []) chunks.push(celChunk(i, r)); });
    const body = Buffer.concat(chunks);
    const head = new Out().u32(16 + body.length).u16(0xf1fa).u16(Math.min(chunks.length, 0xffff)).u16(ms).zeros(2).u32(chunks.length).done();
    return Buffer.concat([head, body]);
  });
  const body = Buffer.concat(frames);
  const header = new Out()
    .u32(128 + body.length).u16(0xa5e0).u16(s.durations.length).u16(s.width).u16(s.height).u16(32).u32(1).u16(100).u32(0).u32(0)
    .u8(0).zeros(3).u16(0).u8(1).u8(1).i16(0).i16(0).u16(16).u16(16).zeros(84).done();
  return Buffer.concat([header, body]);
}

export function framePixels(s: Sprite, f: number): Buffer {
  const px = Buffer.alloc(s.width * s.height * 4);
  for (const l of s.layers) for (const r of l.cels[f] ?? []) {
    for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x; x < r.x + r.w; x++) if (x >= 0 && y >= 0 && x < s.width && y < s.height) px.set(r.color, (y * s.width + x) * 4);
  }
  return px;
}

const CRC = new Int32Array(256).map((_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c;
});
const crc32 = (b: Buffer): number => {
  let c = -1;
  for (const v of b) c = CRC[(c ^ v) & 0xff]! ^ (c >>> 8);
  return (c ^ -1) >>> 0;
};
function pngChunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}
export function png(width: number, height: number, rgba: Buffer): Buffer {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr.set([8, 6, 0, 0, 0], 8);
  const raw = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y++) rgba.copy(raw, y * (width * 4 + 1) + 1, y * width * 4, (y + 1) * width * 4);
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), pngChunk('IHDR', ihdr), pngChunk('IDAT', deflateSync(raw, { level: 0 })), pngChunk('IEND', Buffer.alloc(0))]);
}

export function sheetPng(s: Sprite): Buffer {
  const n = s.durations.length;
  const width = s.width * n;
  const rgba = Buffer.alloc(width * s.height * 4);
  for (let f = 0; f < n; f++) {
    const px = framePixels(s, f);
    for (let y = 0; y < s.height; y++) px.copy(rgba, (y * width + f * s.width) * 4, y * s.width * 4, (y + 1) * s.width * 4);
  }
  return png(width, s.height, rgba);
}

export function sheetJson(s: Sprite): Buffer {
  const doc = {
    frames: s.durations.map((ms, f) => ({
      filename: `${s.name} ${f}.aseprite`,
      frame: { x: f * s.width, y: 0, w: s.width, h: s.height },
      rotated: false,
      trimmed: false,
      spriteSourceSize: { x: 0, y: 0, w: s.width, h: s.height },
      sourceSize: { w: s.width, h: s.height },
      duration: ms,
    })),
    meta: {
      app: 'https://www.aseprite.org/',
      version: '1.3',
      image: `${s.name}.png`,
      format: 'RGBA8888',
      size: { w: s.width * s.durations.length, h: s.height },
      scale: '1',
      frameTags: s.tags.map((t) => ({ name: t.name, from: t.from, to: t.to, direction: t.direction, color: '#000000ff', ...(t.repeat > 0 ? { repeat: String(t.repeat) } : {}) })),
      layers: s.layers.map((l) => ({ name: l.name, opacity: 255, blendMode: 'normal' })),
      slices: s.slices.map((sl) => ({
        name: sl.name,
        color: '#0000ffff',
        keys: sl.keys.map((k) => ({ frame: k.frame, bounds: k.box, ...(k.center ? { center: k.center } : {}), ...(k.pivot ? { pivot: k.pivot } : {}) })),
      })),
    },
  };
  return Buffer.from(`${JSON.stringify(doc, null, 1)}\n`, 'utf8');
}

export interface Files { file: Buffer; sheet: Buffer; image: Buffer }
export const filesOf = (s: Sprite): Files => ({ file: aseprite(s), sheet: sheetJson(s), image: sheetPng(s) });
