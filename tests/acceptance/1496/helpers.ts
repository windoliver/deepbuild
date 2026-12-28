import { spawnSync } from 'node:child_process';
import { constants, copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { inflateSync } from 'node:zlib';
import { afterAll, beforeAll, expect } from 'vitest';

export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };

const HERE = dirname(fileURLToPath(import.meta.url));
export const REPO = join(HERE, '..', '..', '..');
export const FONT_DIR = 'crates/deep-text/fonts';
export const SIZE = 13;
export const LOOK = 'clean';
export const TIMEOUT = 3_600_000;

export const BASE_FACES = [
  'InterVariable.ttf', 'JetBrainsMono-Regular.ttf', 'JetBrainsMono-Medium.ttf', 'STIXTwoMath-Regular.ttf', 'Caveat-Regular.ttf',
  'NotoSansSC-Regular.otf', 'NotoSansArabic-Regular.ttf', 'NotoEmoji-Regular.ttf',
];
export const BASE_FALLBACK = ['cjk', 'arabic', 'emoji'];

export interface Fixture { script: string; text: string; letters: RegExp }
export const FIXTURES: Fixture[] = [
  { script: 'Hangul', text: '한국어 텍스트', letters: /\p{Script=Hangul}/u },
  { script: 'Devanagari', text: 'क्षमा करें', letters: /\p{Script=Devanagari}/u },
  { script: 'Bengali', text: 'বাংলা লেখা', letters: /\p{Script=Bengali}/u },
  { script: 'Tamil', text: 'தமிழ் எழுத்து', letters: /\p{Script=Tamil}/u },
  { script: 'Telugu', text: 'తెలుగు లిపి', letters: /\p{Script=Telugu}/u },
  { script: 'Thai', text: 'สวัสดีครับ', letters: /\p{Script=Thai}/u },
  { script: 'Hebrew', text: 'שלום עולם', letters: /\p{Script=Hebrew}/u },
];
export const fixture = (script: string): Fixture => FIXTURES.find((f) => f.script === script)!;
export const KSSA = 'क्ष';
export const THAI_SENTENCE = 'ภาษาไทยเขียนติดกันโดยไม่มีช่องว่างระหว่างคำ';
export const THAI_ABOVE_MARK = /[ัิ-ื็-๎]/u;

export function isObject(value: JsonValue | undefined): value is JsonObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
export function obj(value: JsonValue | undefined, what: string): JsonObject {
  expect(isObject(value), `${what} is an object, got ${shown(value)}`).toBe(true);
  return value as JsonObject;
}
export function arr(value: JsonValue | undefined, what: string): JsonValue[] {
  expect(Array.isArray(value), `${what} is an array, got ${shown(value)}`).toBe(true);
  return value as JsonValue[];
}
export function num(value: JsonValue | undefined, what: string): number {
  expect(typeof value === 'number' && Number.isFinite(value), `${what} is a finite number, got ${shown(value)}`).toBe(true);
  return value as number;
}
export function str(value: JsonValue | undefined, what: string): string {
  expect(typeof value, `${what} is a string, got ${shown(value)}`).toBe('string');
  return value as string;
}
export const shown = (v: unknown): string => JSON.stringify(v)?.slice(0, 1500) ?? String(v);
export const clone = <T extends JsonValue>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

export function inconclusive(reason: string): never {
  expect.fail(`INCONCLUSIVE: ${reason}; this is not a pass`);
}
export function needsMac(): void {
  if (process.platform !== 'darwin') inconclusive(`GPUI's frame path needs macOS with Metal; this is ${process.platform}`);
}
export function failsNaming(failures: readonly string[], named: string, what: string): void {
  expect(failures.length, `${what}: the planted program passes the check it must fail`).toBeGreaterThan(0);
  expect(failures.some((f) => f.includes(named)), `${what}: a failure names ${named}; the failures: ${failures.slice(0, 8).join(' | ')}`).toBe(true);
}

export const graphemes = (text: string): string[] => [...new Intl.Segmenter('und', { granularity: 'grapheme' }).segment(text)].map((s) => s.segment);
export const codePoints = (text: string): number => [...text].length;
export const needsGlyph = (g: string): boolean => /[^\s\p{Default_Ignorable_Code_Point}]/u.test(g);
export const mapped = (g: string): number[] => [...g].filter((c) => !/[\s\p{Default_Ignorable_Code_Point}]/u.test(c)).map((c) => c.codePointAt(0)!);
export function boundaries(text: string): number[] {
  const out = [0];
  for (const g of graphemes(text)) out.push(out.at(-1)! + g.length);
  return out;
}

export function cutProblems(source: string, shownText: string): string[] {
  if (shownText === source) return [];
  if (!shownText.endsWith('…')) return [`${JSON.stringify(shownText)} is cut without an ellipsis`];
  const kept = shownText.slice(0, -1).trimEnd();
  if (!source.startsWith(kept)) return [`${JSON.stringify(shownText)} isn't a cut of ${JSON.stringify(source)}`];
  const ends = boundaries(source);
  if (ends.includes(kept.length)) return [];
  const k = ends.filter((b) => b < kept.length).length - 1;
  return [`${JSON.stringify(shownText)} cuts inside the cluster ${graphemes(source)[k]!}`];
}

const CARGO_ENV: NodeJS.ProcessEnv = { ...process.env, CARGO_INCREMENTAL: process.env['CARGO_INCREMENTAL'] ?? '0', CARGO_PROFILE_DEV_DEBUG: process.env['CARGO_PROFILE_DEV_DEBUG'] ?? '0' };
export const targetDir = (): string => (process.env['CARGO_TARGET_DIR'] ? resolve(REPO, process.env['CARGO_TARGET_DIR']) : join(REPO, 'target'));
const builtBin = (name: string): string => join(targetDir(), 'debug', name);

export function useBin(name: 'deep-canvas-render' | 'deep-text'): () => string {
  let error = '';
  beforeAll(() => {
    const r = spawnSync('cargo', ['build', '--locked', '--bin', name], { cwd: REPO, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, env: CARGO_ENV });
    if (r.error) error = `cargo could not run: ${r.error.message}`;
    else if (r.status !== 0) error = `cargo build --locked --bin ${name} failed:\n${(r.stderr ?? '').split('\n').filter((l) => !/Blocking waiting|Compiling|Finished|Download/.test(l)).join('\n').slice(-4000)}`;
  }, 7_200_000);
  return () => {
    expect(error, `the binary builds: cargo build --locked --bin ${name}`).toBe('');
    return builtBin(name);
  };
}

export function scratch(prefix: string): string {
  const dir = mkdtempSync(join(tmpdir(), `deep-1496-${prefix}-`));
  afterAll(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

export function run(bin: string, args: string[], lines: JsonObject[], timeoutMs = 3_000_000): JsonObject[] {
  const name = `${basename(bin)} ${args.join(' ')}`;
  const r = spawnSync(bin, args, {
    cwd: REPO, input: `${lines.map((l) => JSON.stringify(l)).join('\n')}\n`, encoding: 'utf8', maxBuffer: 1024 * 1024 * 1024, timeout: timeoutMs, killSignal: 'SIGKILL',
  });
  if (r.error && (r.error as NodeJS.ErrnoException).code !== 'ETIMEDOUT') throw Error(`${name}: ${r.error.message}`);
  expect(r.error, `${name} finished within ${timeoutMs} ms`).toBeUndefined();
  const stdout = r.stdout ?? '';
  expect(r.status, `${name} exited 0; stdout: ${stdout.slice(0, 1500)}; stderr: ${(r.stderr ?? '').slice(-2000)}`).toBe(0);
  const out = stdout.split('\n').filter((l) => l !== '');
  expect(out.length, `${name}: one output line per input line; stdout: ${stdout.slice(0, 1500)}`).toBe(lines.length);
  return out.map((l, i) => {
    let v: JsonValue;
    try { v = JSON.parse(l) as JsonValue; } catch { v = l; }
    return obj(v, `${name}: answer ${i + 1}`);
  });
}

export function accepted(answer: JsonObject, what: string): JsonObject {
  if (answer['ok'] === false && answer['code'] === 'unsupported_platform') inconclusive(`${what} answers unsupported_platform`);
  expect(answer['ok'], `${what} is accepted, got ${shown(answer)}`).toBe(true);
  return answer;
}

export interface TextItem { id: string; text: string; params?: JsonObject; pos?: [number, number] }
export function figure(id: string, size: [number, number], items: TextItem[]): JsonObject {
  return {
    format: 1, id, profile: 'figure', title: `#1496 ${id}`, description: `The #1496 acceptance tests' figure ${id}.`, size,
    layers: { main: { writer: 'agent-a', title: 'Main', order: 'a0' } },
    items: Object.fromEntries(items.map((t, k) => [t.id, {
      id: t.id, kind: 'text@1', layer: 'main', name: t.id, order: `a${k}`, at: { pos: [...(t.pos ?? [8, 6]), 0] },
      params: { text: t.text, font: 'body', size: SIZE, paint: { fill: { role: 'ink' } }, ...(t.params ?? {}) },
    }])),
  };
}
export const fixtureFigure = (f: Fixture, params: JsonObject = {}): JsonObject => figure(`fixture-${f.script.toLowerCase()}`, [240, 32], [{ id: 'text', text: f.text, params }]);

let drawn = 0;
export function drawLine(dir: string, doc: JsonObject, look: JsonValue = LOOK, extra: JsonObject = {}): JsonObject {
  drawn += 1;
  return { out: join(dir, `d${drawn}.png`), doc, look, ...extra };
}

export interface Glyph { index: number; id: number; grapheme: number; font: string; advance: number; role: string | null; pen: [number, number]; outline: (string | number)[][] }
export function glyphsOf(answer: JsonObject, item: string, what: string): Glyph[] {
  const t = obj(obj(answer['texts'], `${what}: texts`)[item], `${what}: texts.${item}`);
  return arr(t['glyphs'], `${what}: texts.${item}.glyphs`).map((g, index) => {
    const o = obj(g, `${what}: ${item}'s glyph ${index}`);
    const m = arr(o['transform'], `${what}: ${item}'s glyph ${index}'s transform`).map((v) => num(v, 'transform'));
    return {
      index, id: num(o['id'], 'glyph id'), grapheme: num(o['grapheme'], 'glyph grapheme'), font: typeof o['font'] === 'string' ? basename(o['font']) : '',
      advance: num(o['advance'], 'glyph advance'), role: typeof o['role'] === 'string' ? o['role'] : null, pen: [m[4]!, m[5]!],
      outline: arr(o['outline'], `${what}: ${item}'s glyph ${index}'s outline`).map((c) => arr(c, 'outline command') as (string | number)[]),
    };
  });
}
export function shownOf(answer: JsonObject, item: string, what: string): string {
  return str(obj(obj(answer['texts'], `${what}: texts`)[item], `${what}: texts.${item}`)['shown'], `${what}: texts.${item}.shown`);
}

export interface Box { x0: number; y0: number; x1: number; y1: number }
export function inkBox(g: Glyph): Box | null {
  const xs: number[] = [];
  const ys: number[] = [];
  for (const c of g.outline) {
    const n = c.slice(1).map(Number);
    for (let i = 0; i + 1 < n.length; i += 2) { xs.push(n[i]! + g.pen[0]); ys.push(n[i + 1]! + g.pen[1]); }
  }
  if (xs.length === 0) return null;
  return { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) };
}

export interface Issue { code: string; severity: string; ids: string[]; actual: JsonObject }
export function issuesOf(answer: JsonObject): Issue[] {
  return (Array.isArray(answer['issues']) ? answer['issues'] : []).filter(isObject).map((i) => ({
    code: String(i['code']), severity: String(i['severity']), ids: Array.isArray(i['ids']) ? i['ids'].map(String) : [], actual: isObject(i['actual']) ? i['actual'] : {},
  }));
}

export interface Look { def: JsonObject; fonts: JsonObject; fallback: string[] }
export function readLook(answer: JsonObject, what: string): Look {
  const def = obj(accepted(answer, what)['look'], `${what}: look`);
  const fonts = obj(def['fonts'], `${what}: fonts`);
  const fallback = arr(def['fallback'] ?? [], `${what}: fallback`).map((v, i) => str(v, `${what}: fallback[${i}]`));
  return { def, fonts, fallback };
}
export function lookOf(bin: string, id: string): Look {
  return readLook(run(bin, ['look'], [{ look: id }])[0]!, `look ${id}`);
}
export function shippedIds(bin: string): string[] {
  const answer = accepted(run(bin, ['look'], [{ list: 'shipped' }])[0]!, 'look list shipped');
  return arr(answer['shipped'], 'look list: shipped').map((v, i) => str(v, `shipped[${i}]`));
}
export function fileOf(look: Look, name: string): string {
  return str(obj(look.fonts[name], `fonts.${name}`)['file'], `fonts.${name}.file`);
}
export function faceOrder(look: Look): { name: string; file: string }[] {
  const roles = isObject(look.def['roles']) ? look.def['roles'] : {};
  const body = typeof roles['body'] === 'string' && roles['body'] in look.fonts ? roles['body'] : 'body';
  return [body, ...look.fallback].map((name) => ({ name, file: fileOf(look, name) }));
}

export interface Sfnt { tables: Map<string, { record: number; offset: number; length: number }>; bytes: Buffer }
export function sfnt(bytes: Buffer, index = 0): Sfnt {
  let base = 0;
  if (bytes.toString('latin1', 0, 4) === 'ttcf') base = bytes.readUInt32BE(12 + 4 * index);
  const count = bytes.readUInt16BE(base + 4);
  const tables = new Map<string, { record: number; offset: number; length: number }>();
  for (let i = 0; i < count; i++) {
    const at = base + 12 + 16 * i;
    tables.set(bytes.toString('latin1', at, at + 4), { record: at, offset: bytes.readUInt32BE(at + 8), length: bytes.readUInt32BE(at + 12) });
  }
  return { tables, bytes };
}
export const faceCount = (bytes: Buffer): number => (bytes.toString('latin1', 0, 4) === 'ttcf' ? bytes.readUInt32BE(8) : 1);
const faces = new Map<string, Sfnt>();
export function readFace(path: string): Sfnt {
  const full = resolve(REPO, path);
  if (!faces.has(full)) faces.set(full, sfnt(readFileSync(full)));
  return faces.get(full)!;
}

export function cmapGlyph(font: Sfnt, cp: number): number {
  const cmap = font.tables.get('cmap');
  if (!cmap) return 0;
  const b = font.bytes;
  const n = b.readUInt16BE(cmap.offset + 2);
  for (let i = 0; i < n; i++) {
    const at = cmap.offset + 4 + 8 * i;
    const platform = b.readUInt16BE(at);
    const encoding = b.readUInt16BE(at + 2);
    if (!(platform === 0 || (platform === 3 && (encoding === 1 || encoding === 10)))) continue;
    const s = cmap.offset + b.readUInt32BE(at + 4);
    const format = b.readUInt16BE(s);
    let g = 0;
    if (format === 12) {
      const groups = b.readUInt32BE(s + 12);
      for (let k = 0; k < groups; k++) {
        const r = s + 16 + 12 * k;
        const start = b.readUInt32BE(r);
        if (cp >= start && cp <= b.readUInt32BE(r + 4)) { g = b.readUInt32BE(r + 8) + (cp - start); break; }
      }
    } else if (format === 4 && cp <= 0xffff) {
      const segX2 = b.readUInt16BE(s + 6);
      const ends = s + 14; const starts = ends + segX2 + 2; const deltas = starts + segX2; const ranges = deltas + segX2;
      for (let k = 0; k < segX2 / 2; k++) {
        if (cp > b.readUInt16BE(ends + 2 * k)) continue;
        const start = b.readUInt16BE(starts + 2 * k);
        if (cp < start) break;
        const delta = b.readInt16BE(deltas + 2 * k);
        const range = b.readUInt16BE(ranges + 2 * k);
        if (range === 0) g = (cp + delta) & 0xffff;
        else {
          const raw = b.readUInt16BE(ranges + 2 * k + range + 2 * (cp - start));
          g = raw === 0 ? 0 : (raw + delta) & 0xffff;
        }
        break;
      }
    }
    if (g !== 0) return g;
  }
  return 0;
}
export const holdsGrapheme = (font: Sfnt, g: string): boolean => mapped(g).every((cp) => cmapGlyph(font, cp) !== 0);

export function expectedFace(order: { file: string }[], g: string, folder = FONT_DIR): string | null {
  return order.find((f) => existsSync(join(REPO, folder, f.file)) && holdsGrapheme(readFace(join(folder, f.file)), g))?.file ?? null;
}

export function fsType(font: Sfnt): number | null {
  const os2 = font.tables.get('OS/2');
  return os2 ? font.bytes.readUInt16BE(os2.offset + 8) : null;
}
export const embeddable = (type: number | null): boolean => type !== null && (type & 0x0002) === 0 && (type & 0x0200) === 0;

export function withoutShapingTables(bytes: Buffer): Buffer {
  const out = Buffer.from(bytes);
  const font = sfnt(out);
  for (const tag of ['GSUB', 'GPOS', 'GDEF', 'morx', 'mort', 'kerx']) {
    const t = font.tables.get(tag);
    if (t) out.writeUInt8(out.readUInt8(t.record + 3) - 1, t.record + 3);
  }
  return out;
}
export function withFsType(bytes: Buffer, type: number): Buffer {
  const out = Buffer.from(bytes);
  for (let i = 0; i < faceCount(out); i++) {
    const os2 = sfnt(out, i).tables.get('OS/2');
    if (os2) out.writeUInt16BE(type, os2.offset + 8);
  }
  return out;
}

export function binBesideFonts(bin: string, dir: string, planted: Map<string, Buffer>): string {
  const home = join(dir, 'bin');
  mkdirSync(join(home, 'fonts'), { recursive: true });
  const copy = join(home, basename(bin));
  copyFileSync(bin, copy, constants.COPYFILE_FICLONE);
  for (const f of readdirSync(join(REPO, FONT_DIR))) copyFileSync(join(REPO, FONT_DIR, f), join(home, 'fonts', f), constants.COPYFILE_FICLONE);
  for (const [f, bytes] of planted) {
    rmSync(join(home, 'fonts', f), { force: true });
    writeFileSync(join(home, 'fonts', f), bytes);
  }
  return copy;
}

export interface Image { width: number; height: number; rgba: Uint8Array }
function paeth(a: number, b: number, c: number): number {
  const p = a + b - c;
  const pa = Math.abs(p - a); const pb = Math.abs(p - b); const pc = Math.abs(p - c);
  return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
}
export function decodePng(file: Buffer): Image {
  if (!file.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) throw Error('not a PNG');
  let at = 8;
  let width = 0; let height = 0; let depth = 0; let color = 0; let interlace = 0;
  const data: Buffer[] = [];
  while (at < file.length) {
    const length = file.readUInt32BE(at);
    const type = file.toString('latin1', at + 4, at + 8);
    const body = file.subarray(at + 8, at + 8 + length);
    if (type === 'IHDR') { width = body.readUInt32BE(0); height = body.readUInt32BE(4); depth = body[8]!; color = body[9]!; interlace = body[12]!; }
    else if (type === 'IDAT') data.push(body);
    else if (type === 'IEND') break;
    at += 12 + length;
  }
  if (depth !== 8 || (color !== 2 && color !== 6) || interlace !== 0) throw Error(`PNG is depth ${depth}, color type ${color}, interlace ${interlace}`);
  const channels = color === 6 ? 4 : 3;
  const stride = width * channels;
  const raw = inflateSync(Buffer.concat(data));
  const rgba = new Uint8Array(width * height * 4);
  let previous = new Uint8Array(stride);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)]!;
    const line = new Uint8Array(raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1)));
    for (let i = 0; i < stride; i++) {
      const a = i >= channels ? line[i - channels]! : 0;
      const b = previous[i]!;
      const c = i >= channels ? previous[i - channels]! : 0;
      const x = line[i]!;
      const v = filter === 0 ? x : filter === 1 ? x + a : filter === 2 ? x + b : filter === 3 ? x + ((a + b) >> 1) : filter === 4 ? x + paeth(a, b, c) : NaN;
      if (Number.isNaN(v)) throw Error(`PNG filter ${filter}`);
      line[i] = v & 255;
    }
    for (let x = 0; x < width; x++) {
      const o = (y * width + x) * 4;
      rgba[o] = line[x * channels]!; rgba[o + 1] = line[x * channels + 1]!; rgba[o + 2] = line[x * channels + 2]!;
      rgba[o + 3] = channels === 4 ? line[x * channels + 3]! : 255;
    }
    previous = line;
  }
  return { width, height, rgba };
}
export function pictureOf(line: JsonObject, answer: JsonObject, what: string): Image {
  accepted(answer, what);
  const out = String(line['out']);
  expect(existsSync(out), `${what}: the PNG was written to ${out}`).toBe(true);
  return decodePng(readFileSync(out));
}

export function inkedPixels(image: Image): number {
  let n = 0;
  for (let p = 0; p < image.width * image.height; p++) {
    const o = p * 4;
    if ([0, 1, 2].some((c) => Math.abs(image.rgba[o + c]! - image.rgba[c]!) > 64)) n++;
  }
  return n;
}

export interface Colors { ground: [number, number, number]; ink: [number, number, number] }
export function lookColors(theme: 'light' | 'dark'): Colors {
  const look = JSON.parse(readFileSync(join(REPO, 'crates', 'deep-canvas-marks', 'looks', 'clean.json'), 'utf8')) as JsonObject;
  const t = obj(obj(look['themes'], 'clean.json: themes')[theme], `clean.json: themes.${theme}`);
  const roles = { ...obj(look['roles'], 'clean.json: roles'), ...(isObject(t['roles']) ? t['roles'] : {}) };
  const palette = { ...obj(look['palette'], 'clean.json: palette'), ...(isObject(t['palette']) ? t['palette'] : {}) };
  const rgb = (role: string): [number, number, number] => {
    const hex = str(palette[str(roles[role], `clean.json: the ${theme} role ${role}`)], `clean.json: the ${theme} ${role}'s color`);
    return [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as [number, number, number];
  };
  return { ground: rgb('ground'), ink: rgb('ink') };
}

export interface Cover { sum: number; cx: number; cy: number }
export function coverage(image: Image, colors: Colors): Cover {
  const [g, i] = [colors.ground[0], colors.ink[0]];
  let sum = 0; let sx = 0; let sy = 0;
  for (let y = 0; y < image.height; y++) {
    for (let x = 0; x < image.width; x++) {
      const c = (image.rgba[(y * image.width + x) * 4]! - g) / (i - g);
      sum += c; sx += c * (x + 0.5); sy += c * (y + 0.5);
    }
  }
  return { sum, cx: sum ? sx / sum : NaN, cy: sum ? sy / sum : NaN };
}
