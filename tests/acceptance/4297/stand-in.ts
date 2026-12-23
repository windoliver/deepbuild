import { inflateSync } from 'node:zlib';
import { CLASS, COLUMNS, LEGEND, ROWS, wayTo, type Cell } from './maze.ts';

const SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const IN_BASE64 = /iVBORw0KGgo[A-Za-z0-9+/_\-\s]*/;
const ALL_BASE64 = /^[A-Za-z0-9+/_\-\s]{64,}={0,2}$/;
const CHANNELS: Record<number, number> = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 };

interface Chunk { type: string; body: Buffer; end: number }
function* chunksFrom(png: Buffer, start: number): Generator<Chunk> {
  for (let at = start + SIGNATURE.length; at + 12 <= png.length;) {
    const end = at + 12 + png.readUInt32BE(at);
    yield { type: png.toString('latin1', at + 4, at + 8), body: png.subarray(at + 8, end - 4), end };
    at = end;
  }
}

export function parsed(text: string): unknown {
  try { return JSON.parse(text); } catch { return undefined; }
}
export interface Said { pictures: Buffer[]; words: string }
const joined = (parts: Said[], words: string): Said => ({ pictures: parts.flatMap((p) => p.pictures), words });

const endOf = (bytes: Buffer, at: number): number => [...chunksFrom(bytes, at)].find((c) => c.type === 'IEND')?.end ?? bytes.length;
function saidInBytes(bytes: Buffer): Said {
  const at = bytes.indexOf(SIGNATURE);
  if (at < 0) return saidInText(bytes.toString('utf8'));
  const end = endOf(bytes, at);
  const [before, after] = [saidInBytes(bytes.subarray(0, at)), saidInBytes(bytes.subarray(end))];
  return { pictures: [...before.pictures, Buffer.from(bytes.subarray(at, end)), ...after.pictures], words: `${before.words} ${after.words}` };
}
function pastCharacters(text: string, from: number, count: number): number {
  let at = from;
  for (let left = count; left > 0 && at < text.length; at++) if (text[at]!.trim()) left -= 1;
  return at;
}
function saidInText(text: string): Said {
  const tree = /^\s*[[{]/.test(text) ? parsed(text) : undefined;
  if (tree !== undefined) return said(tree);
  if (text.includes(SIGNATURE.toString('latin1'))) return saidInBytes(Buffer.from(text, 'latin1'));
  const whole = ALL_BASE64.test(text) ? Buffer.from(text, 'base64') : undefined;
  if (whole?.includes(SIGNATURE)) return saidInBytes(whole);
  const found = IN_BASE64.exec(text);
  if (!found) return { pictures: [], words: text };
  const bytes = Buffer.from(found[0], 'base64');
  const end = endOf(bytes, 0);
  const rest = saidInText(`${text.slice(0, found.index)} ${text.slice(pastCharacters(text, found.index, Math.ceil((end * 4) / 3))).replace(/^={1,2}/, '')}`);
  return joined([{ pictures: [bytes.subarray(0, end)], words: '' }, rest], rest.words);
}
export function said(value: unknown): Said {
  if (value instanceof Uint8Array) return saidInBytes(Buffer.from(value));
  if (typeof value === 'string') return saidInText(value);
  if (Array.isArray(value)) {
    const parts = value.map(said);
    return joined(parts, `[${parts.map((p) => p.words).join(',')}]`);
  }
  if (value === null || typeof value !== 'object') return { pictures: [], words: String(value) };
  const parts = Object.entries(value).map(([key, v]) => ({ key, ...said(v) }));
  return joined(parts, parts.map((p) => `${p.key}: ${p.words}`).join('\n'));
}

type Rgb = [number, number, number];
export interface Picture { width: number; height: number; at: (x: number, y: number) => Rgb }
const paeth = (a: number, b: number, c: number): number => {
  const [pa, pb, pc] = [Math.abs(b - c), Math.abs(a - c), Math.abs(a + b - 2 * c)];
  return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
};
export function decoded(png: Buffer): Picture {
  const chunks = [...chunksFrom(png, 0)];
  const head = chunks.find((c) => c.type === 'IHDR')!.body;
  const [width, height, depth, color, interlace] = [head.readUInt32BE(0), head.readUInt32BE(4), head[8]!, head[9]!, head[12]!];
  if (depth !== 8 || interlace !== 0) throw Error(`the stand-in reads a PNG of 8 bits a channel with no interlace, not ${depth} bits with interlace ${interlace}`);
  const n = CHANNELS[color]!;
  const palette = chunks.find((c) => c.type === 'PLTE')?.body;
  const raw = inflateSync(Buffer.concat(chunks.filter((c) => c.type === 'IDAT').map((c) => c.body)));
  const stride = width * n;
  const lines = [Buffer.alloc(stride)];
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)]!;
    const line = Buffer.from(raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1)));
    const above = lines[y]!;
    for (let i = 0; i < stride; i++) {
      const [left, up, corner] = [i >= n ? line[i - n]! : 0, above[i]!, i >= n ? above[i - n]! : 0];
      line[i] = line[i]! + [0, left, up, (left + up) >> 1, paeth(left, up, corner)][filter]!;
    }
    lines.push(line);
  }
  const at = (x: number, y: number): Rgb => {
    const p = lines[y + 1]!.subarray(x * n);
    if (color === 3) return [...palette!.subarray(p[0]! * 3, p[0]! * 3 + 3)] as Rgb;
    return n < 3 ? [p[0]!, p[0]!, p[0]!] : [p[0]!, p[1]!, p[2]!];
  };
  return { width, height, at };
}

export function drawnIn(png: Buffer): { walker: Cell | undefined; exit: Cell | undefined; open: (cell: Cell) => boolean } {
  const picture = decoded(png);
  const center = ([x, y]: Cell): Rgb => picture.at(Math.floor(((x + 0.5) / COLUMNS) * picture.width), Math.floor(((y + 0.5) / ROWS) * picture.height));
  const legend = LEGEND.map((_, i) => center([i, 0]));
  const far = (a: Rgb, b: Rgb): number => a.reduce((sum, v, i) => sum + (v - b[i]!) ** 2, 0);
  const what = (cell: Cell): string => {
    const distances = legend.map((color) => far(color, center(cell)));
    return cell[1] === 0 ? 'wall' : LEGEND[distances.indexOf(Math.min(...distances))]!;
  };
  const cells: Cell[] = Array.from({ length: COLUMNS * ROWS }, (_, i) => [i % COLUMNS, Math.floor(i / COLUMNS)]);
  return { walker: cells.find((c) => what(c) === 'walker'), exit: cells.find((c) => what(c) === 'exit'), open: (cell) => what(cell) !== 'wall' };
}

const NO_ROW = 'I see no way out.';
const move = (way: number[] | undefined): string => (way?.length ? `[${way[0]}, 0, 0]` : NO_ROW);
export function answer(request: unknown): string {
  const { pictures, words } = said(request);
  if (pictures[0]) {
    const { walker, exit, open } = drawnIn(pictures[0]);
    return walker && exit ? move(wayTo(open, walker, exit)) : NO_ROW;
  }
  const numbers = (name: string): number[] => JSON.parse(new RegExp(`"${name}":(\\[[\\d,]*\\])`).exec(words)?.[1] ?? '[]') as number[];
  const [cell, cells] = [numbers('cell'), numbers('cells')];
  const exit = cells.indexOf(CLASS.exit);
  return cell.length === 2 && exit >= 0 ? move(wayTo(([x, y]) => cells[y * COLUMNS + x] !== CLASS.blocked, cell as Cell, [exit % COLUMNS, Math.floor(exit / COLUMNS)])) : NO_ROW;
}
