import { execFile, spawn, type ChildProcess } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { userInfo } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { inflateSync } from 'node:zlib';
import { afterAll, beforeAll } from 'vitest';

export const SUITE = dirname(fileURLToPath(import.meta.url));
export const REPO = join(SUITE, '..', '..', '..');
const FIXTURES_1498 = join(REPO, 'tests', 'acceptance', '1498', 'fixtures');
export const RECORD = join(FIXTURES_1498, 'record.events.jsonl');
export const NOTE: Json = JSON.parse(readFileSync(join(FIXTURES_1498, 'note.doc.json'), 'utf8')) as Json;
export const NOTE_ITEM = 'dd-note';
export const NOTE_SESSION = '01DD1498NT0000000000000002';
export const ARABIC_RUN = 'ريال سعودي';
export const THIRD_LINE = 'Paid in ريال سعودي and USD by March';
export const PLANT_NO_ARABIC = 'no_arabic_fallback';

export type Json = Record<string, unknown>;
export type Point = [number, number];
export type Box = [number, number, number, number];

export function noteText(): string {
  const items = NOTE.items as Record<string, { params?: { text?: unknown } }> | undefined;
  const text = items?.[NOTE_ITEM]?.params?.text;
  if (typeof text !== 'string') throw Error(`tests/acceptance/1498/fixtures/note.doc.json has no text item ${NOTE_ITEM}`);
  return text;
}

const BIN_DIR = `/tmp/dd5666-bin-${userInfo().uid}`;
let built: Promise<string> | undefined;
export function driveBinary(): Promise<string> {
  built ??= new Promise((resolve, reject) => {
    const env = { ...process.env, CARGO_INCREMENTAL: '0', CARGO_PROFILE_DEV_DEBUG: '0' };
    const args = ['cargo', 'build', '--locked', '-q', '-p', 'deep-replica', '--bin', 'deep-drive', '--features', 'env-plants'];
    execFile(join(REPO, 'scripts', 'lease'), args, { cwd: REPO, env, maxBuffer: 64 * 1024 * 1024 }, (error, _stdout, stderr) => {
      if (error) {
        reject(Error(`BLOCKED: scripts/lease ${args.join(' ')} failed: ${String(stderr).trim().slice(-2000) || error.message}`));
        return;
      }
      try {
        mkdirSync(BIN_DIR, { recursive: true });
        const out = join(BIN_DIR, 'deep-drive');
        copyFileSync(join(process.env.CARGO_TARGET_DIR ?? join(REPO, 'target'), 'debug', 'deep-drive'), out);
        resolve(out);
      } catch (e) {
        reject(e as Error);
      }
    });
  });
  return built;
}

const started: Replica[] = [];
const folders: string[] = [];
export function useDrive(): void {
  beforeAll(async () => {
    await driveBinary();
  }, 3_600_000);
  afterAll(async () => {
    for (const r of started.splice(0)) await r.stop();
    for (const dir of folders.splice(0)) rmSync(dir, { recursive: true, force: true });
  }, 60_000);
}

function envWithoutDeepSettings(): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {};
  for (const [key, value] of Object.entries(process.env)) if (!key.startsWith('DEEP_')) env[key] = value;
  return env;
}

function asBox(value: unknown, what: string): Box {
  if (!Array.isArray(value) || value.length !== 4 || !value.every((n) => typeof n === 'number')) throw Error(`${what} is no [x, y, w, h]: ${JSON.stringify(value)}`);
  return [value[0] as number, value[1] as number, value[2] as number, value[3] as number];
}

export class Replica {
  private buffer = '';
  private readonly waiting: ((line: Json) => void)[] = [];
  private exited = false;
  private err = '';

  private constructor(private readonly child: ChildProcess) {
    child.stdout!.setEncoding('utf8').on('data', (d: string) => {
      this.buffer += d;
      for (let i = this.buffer.indexOf('\n'); i >= 0; i = this.buffer.indexOf('\n')) {
        const line = this.buffer.slice(0, i);
        this.buffer = this.buffer.slice(i + 1);
        let parsed: Json;
        try {
          parsed = JSON.parse(line) as Json;
        } catch {
          parsed = { unparsed: line };
        }
        this.waiting.shift()?.(parsed);
      }
    });
    child.stderr!.setEncoding('utf8').on('data', (d: string) => {
      this.err = (this.err + d).slice(-4000);
    });
    child.on('exit', () => {
      this.exited = true;
      for (const wake of this.waiting.splice(0)) wake({ exited: true });
    });
  }

  static async launch(plant?: string): Promise<Replica> {
    if (process.platform !== 'darwin') throw Error('INCONCLUSIVE: the replica renders on macOS only (crates/deep-replica/src/deep_drive.rs); this test never passes elsewhere');
    const bin = await driveBinary();
    const dir = mkdtempSync('/tmp/dd5666-');
    folders.push(dir);
    const out = join(dir, 'out');
    const home = join(dir, 'home');
    mkdirSync(out);
    mkdirSync(home);
    const env: NodeJS.ProcessEnv = { ...envWithoutDeepSettings(), HOME: home, TMPDIR: dir };
    if (plant) env.DEEP_DRIVE_PLANT = plant;
    const child = spawn(bin, ['--out', out], { cwd: REPO, env, stdio: ['pipe', 'pipe', 'pipe'] });
    const r = new Replica(child);
    started.push(r);
    const ready = await r.next(300_000);
    if (ready.ready !== true) {
      throw Error(`deep-drive didn't start${plant ? ` as the planted replica ${plant} (README, The contract)` : ''}: ${JSON.stringify(ready).slice(0, 300)} ${r.err.slice(-600)}`);
    }
    await r.must('launching on #1498\'s fixture record', { call: 'launch', launch: { from: 'fixture', fixture: RECORD } });
    return r;
  }

  private next(ms: number): Promise<Json> {
    if (this.exited) return Promise.resolve({ exited: true });
    return new Promise((resolve) => {
      // deadline: a replica that never answers fails the call as BLOCKED instead of hanging the file
      const timer = setTimeout(() => resolve({ timedOut: ms }), ms);
      this.waiting.push((line) => {
        clearTimeout(timer);
        resolve(line);
      });
    });
  }

  async call(args: Json): Promise<Json> {
    const reply = this.next(300_000);
    this.child.stdin!.write(`${JSON.stringify(args)}\n`);
    const got = await reply;
    if (got.exited || got.timedOut || got.unparsed !== undefined) {
      throw Error(`BLOCKED: deep-drive gave no JSON reply to ${String(args.call)}: ${JSON.stringify(got).slice(0, 300)} ${this.err.slice(-600)}`);
    }
    return got;
  }

  async must(what: string, args: Json): Promise<Json> {
    const reply = await this.call(args);
    if (reply.ok !== true) throw Error(`${what}: the replica answered ${JSON.stringify(reply.error ?? reply).slice(0, 700)} to ${JSON.stringify(args).slice(0, 300)}`);
    return reply;
  }

  async probeBox(locator: Json, what: string): Promise<Box> {
    const r = await this.must(`probing ${what}`, { call: 'probe', locator });
    return asBox(r.box, `probe's box for ${what}`);
  }

  async screenshotPath(): Promise<string> {
    const r = await this.must('a screenshot of the window', { call: 'screenshot', screenshot: { target: 'window' } });
    if (typeof r.path !== 'string') throw Error(`screenshot answers no path: ${JSON.stringify(r).slice(0, 300)}`);
    return r.path;
  }

  async stop(): Promise<void> {
    try {
      this.child.stdin!.end();
    } catch {
      return;
    }
    if (!this.exited) {
      await new Promise<void>((resolve) => {
        // deadline: a replica that ignores its closed stdin is killed by its PID instead of hanging the file
        const timer = setTimeout(resolve, 5_000);
        this.child.once('exit', () => {
          clearTimeout(timer);
          resolve();
        });
      });
    }
    if (!this.exited && this.child.pid) {
      try {
        process.kill(this.child.pid, 'SIGKILL');
      } catch {
        return;
      }
    }
  }
}

export interface Image { width: number; height: number; rgba: Uint8Array }

function paeth(a: number, b: number, c: number): number {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
}

export function decodePng(file: Buffer): Image {
  if (!file.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) throw Error('the screenshot is not a PNG');
  let at = 8;
  let width = 0;
  let height = 0;
  let depth = 0;
  let color = 0;
  let interlace = 0;
  const data: Buffer[] = [];
  while (at < file.length) {
    const length = file.readUInt32BE(at);
    const type = file.toString('latin1', at + 4, at + 8);
    const body = file.subarray(at + 8, at + 8 + length);
    if (type === 'IHDR') {
      width = body.readUInt32BE(0);
      height = body.readUInt32BE(4);
      depth = body[8]!;
      color = body[9]!;
      interlace = body[12]!;
    } else if (type === 'IDAT') data.push(body);
    else if (type === 'IEND') break;
    at += 12 + length;
  }
  const channels = ({ 0: 1, 2: 3, 4: 2, 6: 4 } as Record<number, number>)[color];
  if (!channels || interlace !== 0 || depth !== 8) throw Error(`PNG color type ${color}, depth ${depth}, interlace ${interlace} is not one this reader takes`);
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
      if (channels <= 2) {
        const g = line[x * channels]!;
        rgba[o] = g;
        rgba[o + 1] = g;
        rgba[o + 2] = g;
        rgba[o + 3] = channels === 2 ? line[x * channels + 1]! : 255;
      } else {
        rgba[o] = line[x * channels]!;
        rgba[o + 1] = line[x * channels + 1]!;
        rgba[o + 2] = line[x * channels + 2]!;
        rgba[o + 3] = channels === 4 ? line[x * channels + 3]! : 255;
      }
    }
    previous = line;
  }
  return { width, height, rgba };
}

export interface Region { x0: number; y0: number; x1: number; y1: number }
export interface Component { x0: number; y0: number; x1: number; y1: number; area: number; pixels: number[] }

const luma = (img: Image, x: number, y: number): number => {
  const o = (y * img.width + x) * 4;
  return 0.2126 * img.rgba[o]! + 0.7152 * img.rgba[o + 1]! + 0.0722 * img.rgba[o + 2]!;
};

export function inkMask(img: Image, r: Region): { w: number; h: number; ink: Uint8Array } {
  const w = r.x1 - r.x0;
  const h = r.y1 - r.y0;
  const counts = new Map<number, number>();
  for (let y = r.y0; y < r.y1; y++) for (let x = r.x0; x < r.x1; x++) {
    const l = Math.round(luma(img, x, y));
    counts.set(l, (counts.get(l) ?? 0) + 1);
  }
  const ground = [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 0;
  const ink = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) ink[y * w + x] = Math.abs(luma(img, r.x0 + x, r.y0 + y) - ground) > 80 ? 1 : 0;
  return { w, h, ink };
}

export function components(mask: { w: number; h: number; ink: Uint8Array }): Component[] {
  const { w, h, ink } = mask;
  const seen = new Uint8Array(w * h);
  const out: Component[] = [];
  for (let start = 0; start < w * h; start++) {
    if (!ink[start] || seen[start]) continue;
    const stack = [start];
    seen[start] = 1;
    const c: Component = { x0: w, y0: h, x1: -1, y1: -1, area: 0, pixels: [] };
    while (stack.length) {
      const i = stack.pop()!;
      const x = i % w;
      const y = (i - x) / w;
      c.area++;
      c.pixels.push(i);
      c.x0 = Math.min(c.x0, x);
      c.y0 = Math.min(c.y0, y);
      c.x1 = Math.max(c.x1, x);
      c.y1 = Math.max(c.y1, y);
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const nx = x + dx;
        const ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
        const j = ny * w + nx;
        if (ink[j] && !seen[j]) {
          seen[j] = 1;
          stack.push(j);
        }
      }
    }
    out.push(c);
  }
  return out;
}

export function isHollowRectangle(c: Component, maskWidth: number): boolean {
  const cw = c.x1 - c.x0 + 1;
  const ch = c.y1 - c.y0 + 1;
  if (cw < 5 || ch < 8) return false;
  const on = new Set(c.pixels);
  const at = (x: number, y: number): boolean => on.has((c.y0 + y) * maskWidth + c.x0 + x);
  const rowCover = (y: number): number => Array.from({ length: cw }, (_, x) => at(x, y)).filter(Boolean).length / cw;
  const colCover = (x: number): number => Array.from({ length: ch }, (_, y) => at(x, y)).filter(Boolean).length / ch;
  const edge = (cover: (i: number) => number, first: number, second: number): number => Math.max(cover(first), cover(second));
  const sides = [edge(rowCover, 0, 1), edge(rowCover, ch - 1, ch - 2), edge(colCover, 0, 1), edge(colCover, cw - 1, cw - 2)];
  if (sides.some((s) => s < 0.85)) return false;
  const ix = Math.max(2, Math.round(cw * 0.3));
  const iy = Math.max(2, Math.round(ch * 0.3));
  let inner = 0;
  let inked = 0;
  for (let y = iy; y < ch - iy; y++) for (let x = ix; x < cw - ix; x++) {
    inner++;
    if (at(x, y)) inked++;
  }
  return inner > 0 && inked / inner <= 0.15;
}

export interface RunReading { region: Region; lineHeight: number; inkPixels: number; parts: Component[]; boxes: Component[] }

export function readRun(img: Image, region: Region, lineHeight: number): RunReading {
  const mask = inkMask(img, region);
  const parts = components(mask);
  const boxes = parts.filter((c) => isHollowRectangle(c, mask.w));
  const inkPixels = parts.reduce((sum, c) => sum + c.area, 0);
  return { region, lineHeight, inkPixels, parts, boxes };
}

export function arabicRunFailures(reading: RunReading): string[] {
  const { parts, boxes, lineHeight, inkPixels, region } = reading;
  const where = `the region [${region.x0}, ${region.y0}, ${region.x1}, ${region.y1}] where the note's Arabic run "${ARABIC_RUN}" is laid out`;
  const failures: string[] = [];
  if (boxes.length) failures.push(`missing-glyph box: ${boxes.length} hollow rectangle(s) in ${where}, at ${boxes.map((b) => `[${b.x0 + region.x0}, ${b.y0 + region.y0}, ${b.x1 - b.x0 + 1}, ${b.y1 - b.y0 + 1}]`).join(', ')}`);
  if (inkPixels < lineHeight * lineHeight * 0.5) {
    failures.push(`no Arabic ink: ${inkPixels} ink pixels in ${where}, fewer than half a line height squared (${Math.round(lineHeight * lineHeight * 0.5)})`);
    return failures;
  }
  const strokes = parts.filter((c) => c.area > (lineHeight / 8) ** 2 * 3);
  const joined = strokes.filter((c) => c.x1 - c.x0 + 1 >= lineHeight * 0.7);
  if (!joined.length) failures.push(`no joined Arabic letters: no ink part in ${where} is as wide as 0.7 of a line height (${Math.round(lineHeight * 0.7)} px), as "سعو" joined in Noto Sans Arabic is; widths ${JSON.stringify(strokes.map((c) => c.x1 - c.x0 + 1))}`);
  const baseline = Math.max(...strokes.map((c) => c.y1), 0);
  const middle = strokes.length ? strokes.map((c) => (c.y0 + c.y1) / 2).sort((a, b) => a - b)[Math.floor(strokes.length / 2)]! : 0;
  const dots = parts.filter((c) => {
    const cw = c.x1 - c.x0 + 1;
    const ch = c.y1 - c.y0 + 1;
    return cw <= lineHeight / 5 && ch <= lineHeight / 5 && c.area >= 3 && c.y0 > middle && !strokes.includes(c);
  });
  if (dots.length < 2) failures.push(`no dots below the letters: ${dots.length} small part(s) below the run's middle in ${where}, where "ي" in "ريال" and in "سعودي" each set two dots below (baseline at ${baseline})`);
  return failures;
}
