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
export const NOTE_SESSION = '01DD1498NT0000000000000002';
export const NOTE_ITEM = 'dd-note';
export const ARABIC_RUN = 'ريال سعودي';
export const THIRD_LINE = 'Paid in ريال سعودي and USD by March';
export const PLANT_NO_ARABIC_FALLBACK = 'no_arabic_fallback';

export const TAG = {
  ac1: '#5666.4b0853fc',
  ac2: '#5666.e39311c2',
} as const;

export type Obj = Record<string, any>;
export type Box = [number, number, number, number];

export function noteDocument(): Obj {
  return JSON.parse(readFileSync(join(FIXTURES_1498, 'note.doc.json'), 'utf8')) as Obj;
}

const BIN_DIR = `/tmp/dd5666b-bin-${userInfo().uid}`;
let built: Promise<string> | undefined;
export function driveBinary(): Promise<string> {
  built ??= new Promise((resolve, reject) => {
    const env = { ...process.env, CARGO_INCREMENTAL: '0', CARGO_PROFILE_DEV_DEBUG: '0' };
    const args = ['build', '--locked', '-q', '-p', 'deep-replica', '--bin', 'deep-drive', '--features', 'env-plants'];
    execFile('cargo', args, { cwd: REPO, env, maxBuffer: 64 * 1024 * 1024 }, (error, _stdout, stderr) => {
      if (error) {
        reject(Error(`BLOCKED: cargo ${args.join(' ')} failed: ${String(stderr).trim().slice(-2000) || error.message}`));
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

export class Replica {
  private buffer = '';
  private readonly waiting: ((line: Obj) => void)[] = [];
  private exited = false;
  private err = '';
  private readonly child: ChildProcess;

  private constructor(child: ChildProcess) {
    this.child = child;
    child.stdout!.setEncoding('utf8').on('data', (d: string) => {
      this.buffer += d;
      for (let i = this.buffer.indexOf('\n'); i >= 0; i = this.buffer.indexOf('\n')) {
        const line = this.buffer.slice(0, i);
        this.buffer = this.buffer.slice(i + 1);
        let parsed: Obj;
        try {
          parsed = JSON.parse(line) as Obj;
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
    const dir = mkdtempSync('/tmp/dd5666b-');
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

  private next(ms: number): Promise<Obj> {
    if (this.exited) return Promise.resolve({ exited: true });
    return new Promise((resolve) => {
      const timer = setTimeout(() => resolve({ timedOut: ms }), ms); // deadline: a replica that never answers fails the call as BLOCKED instead of hanging
      this.waiting.push((line) => {
        clearTimeout(timer);
        resolve(line);
      });
    });
  }

  async must(what: string, args: Obj): Promise<Obj> {
    const reply = this.next(300_000);
    this.child.stdin!.write(`${JSON.stringify(args)}\n`);
    const got = await reply;
    if (got.exited || got.timedOut || got.unparsed !== undefined) {
      throw Error(`BLOCKED: deep-drive gave no JSON reply to ${String(args.call)}: ${JSON.stringify(got).slice(0, 300)} ${this.err.slice(-600)}`);
    }
    if (got.ok !== true) throw Error(`${what}: the replica answered ${JSON.stringify(got.error ?? got).slice(0, 700)} to ${JSON.stringify(args).slice(0, 300)}`);
    return got;
  }

  async showNoteOnItsPage(): Promise<void> {
    await this.must('showing #1498\'s note as its session\'s deep_show', { call: 'show', show: { session: NOTE_SESSION, document: noteDocument() } });
    const address = `session/${NOTE_SESSION}`;
    const opened = await this.must(`opening ${address}`, { call: 'open', open: { address } });
    if (opened.address !== address) throw Error(`opening ${address} shows ${JSON.stringify(opened.address)}`);
    await this.must('waiting for the note to draw', { call: 'wait_for', locator: { item: NOTE_ITEM }, wait_for: { state: 'visible' }, timeout: 10_000 });
  }

  async caretBox(offset: number): Promise<Box> {
    const r = await this.must(`probing the caret before grapheme ${offset} of the note`, { call: 'probe', locator: { item: NOTE_ITEM, offset } });
    const b: unknown = r.box;
    if (!Array.isArray(b) || b.length !== 4 || !b.every((n) => typeof n === 'number')) throw Error(`probe's box for the caret at ${offset} is no [x, y, w, h]: ${JSON.stringify(b)}`);
    return [b[0] as number, b[1] as number, b[2] as number, b[3] as number];
  }

  async windowScreenshot(): Promise<Picture> {
    const r = await this.must('a screenshot of the window', { call: 'screenshot', screenshot: { target: 'window' } });
    if (typeof r.path !== 'string') throw Error(`screenshot answers no path: ${JSON.stringify(r).slice(0, 300)}`);
    return decodePng(readFileSync(r.path));
  }

  async stop(): Promise<void> {
    try {
      this.child.stdin!.end();
    } catch {
      return;
    }
    await new Promise<void>((resolve) => {
      if (this.exited) return resolve();
      const timer = setTimeout(resolve, 5_000); // deadline: a replica still running 5 s after its stdin ends is killed by its PID
      this.child.once('exit', () => {
        clearTimeout(timer);
        resolve();
      });
    });
    if (!this.exited && this.child.pid) {
      try {
        process.kill(this.child.pid, 'SIGKILL');
      } catch {
        return;
      }
    }
  }
}

export interface Picture { width: number; height: number; rgba: Uint8Array }
function paeth(a: number, b: number, c: number): number {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
}
export function decodePng(file: Buffer): Picture {
  if (!file.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) throw Error('the screenshot is not a PNG');
  let p = 8;
  let width = 0;
  let height = 0;
  let depth = 0;
  let color = 0;
  let interlace = 0;
  const data: Buffer[] = [];
  while (p < file.length) {
    const len = file.readUInt32BE(p);
    const type = file.toString('latin1', p + 4, p + 8);
    const body = file.subarray(p + 8, p + 8 + len);
    if (type === 'IHDR') {
      width = body.readUInt32BE(0);
      height = body.readUInt32BE(4);
      depth = body[8]!;
      color = body[9]!;
      interlace = body[12]!;
    } else if (type === 'IDAT') data.push(body);
    else if (type === 'IEND') break;
    p += 12 + len;
  }
  if (depth !== 8 || (color !== 2 && color !== 6) || interlace !== 0) throw Error(`the screenshot PNG is depth ${depth}, color type ${color}, interlace ${interlace}`);
  const ch = color === 6 ? 4 : 3;
  const stride = width * ch;
  const raw = inflateSync(Buffer.concat(data));
  const rgba = new Uint8Array(width * height * 4);
  let prev = new Uint8Array(stride);
  for (let y = 0; y < height; y++) {
    const f = raw[y * (stride + 1)]!;
    const line = new Uint8Array(raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1)));
    for (let i = 0; i < stride; i++) {
      const a = i >= ch ? line[i - ch]! : 0;
      const b = prev[i]!;
      const c = i >= ch ? prev[i - ch]! : 0;
      const x = line[i]!;
      line[i] = (f === 0 ? x : f === 1 ? x + a : f === 2 ? x + b : f === 3 ? x + ((a + b) >> 1) : x + paeth(a, b, c)) & 255;
    }
    for (let x = 0; x < width; x++) {
      const o = (y * width + x) * 4;
      rgba[o] = line[x * ch]!;
      rgba[o + 1] = line[x * ch + 1]!;
      rgba[o + 2] = line[x * ch + 2]!;
      rgba[o + 3] = ch === 4 ? line[x * ch + 3]! : 255;
    }
    prev = line;
  }
  return { width, height, rgba };
}

export interface Regions { latin: Box; arabic: Box }

export async function thirdLineRegions(r: Replica, note: Obj): Promise<Regions> {
  const text = note.items?.[NOTE_ITEM]?.params?.text;
  if (typeof text !== 'string') throw Error(`#1498's note has no text item ${NOTE_ITEM}`);
  const lineStart = text.lastIndexOf('\n') + 1;
  if (text.slice(lineStart) !== THIRD_LINE) throw Error(`#1498's note's third line reads ${JSON.stringify(text.slice(lineStart))}, not ${JSON.stringify(THIRD_LINE)}`);
  if ([...text].length !== text.length) throw Error('#1498\'s note holds an astral code point, so string offsets are not grapheme offsets');
  const atLineStart = await r.caretBox(lineStart);
  const afterPaid = await r.caretBox(lineStart + 'Paid'.length);
  const afterIn = await r.caretBox(lineStart + THIRD_LINE.indexOf(' ' + ARABIC_RUN));
  const beforeAnd = await r.caretBox(lineStart + THIRD_LINE.indexOf('and USD'));
  const top = Math.min(atLineStart[1], afterIn[1], beforeAnd[1]);
  const bottom = Math.max(atLineStart[1] + atLineStart[3], afterIn[1] + afterIn[3], beforeAnd[1] + beforeAnd[3]);
  if (!(afterPaid[0] > atLineStart[0] && beforeAnd[0] > afterIn[0])) {
    throw Error(`the third line's carets don't run left to right around the Arabic run: line start ${JSON.stringify(atLineStart)}, after "Paid" ${JSON.stringify(afterPaid)}, after "in" ${JSON.stringify(afterIn)}, before "and" ${JSON.stringify(beforeAnd)}`);
  }
  return {
    latin: [atLineStart[0], top, afterPaid[0] - atLineStart[0], bottom - top],
    arabic: [afterIn[0], top, beforeAnd[0] - afterIn[0], bottom - top],
  };
}

const at = (pic: Picture, x: number, y: number): [number, number, number] => {
  const o = (y * pic.width + x) * 4;
  return [pic.rgba[o]!, pic.rgba[o + 1]!, pic.rgba[o + 2]!];
};

function clampedBox(pic: Picture, b: Box): Box {
  const x0 = Math.max(0, Math.floor(b[0]));
  const y0 = Math.max(0, Math.floor(b[1]));
  const x1 = Math.min(pic.width, Math.ceil(b[0] + b[2]));
  const y1 = Math.min(pic.height, Math.ceil(b[1] + b[3]));
  return [x0, y0, Math.max(0, x1 - x0), Math.max(0, y1 - y0)];
}

function commonestColor(pic: Picture, b: Box): [number, number, number] {
  const counts = new Map<number, number>();
  for (let y = b[1]; y < b[1] + b[3]; y++) {
    for (let x = b[0]; x < b[0] + b[2]; x++) {
      const [r, g, bl] = at(pic, x, y);
      const key = (r << 16) | (g << 8) | bl;
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
  }
  let best = 0;
  let most = -1;
  for (const [key, n] of counts) if (n > most) [best, most] = [key, n];
  return [(best >> 16) & 255, (best >> 8) & 255, best & 255];
}

export interface InkMask { box: Box; width: number; height: number; ink: Uint8Array }

export function inkIn(pic: Picture, region: Box, ground: [number, number, number]): InkMask {
  const b = clampedBox(pic, region);
  const ink = new Uint8Array(b[2] * b[3]);
  for (let y = 0; y < b[3]; y++) {
    for (let x = 0; x < b[2]; x++) {
      const [r, g, bl] = at(pic, b[0] + x, b[1] + y);
      if (Math.abs(r - ground[0]) + Math.abs(g - ground[1]) + Math.abs(bl - ground[2]) > 96) ink[y * b[2] + x] = 1;
    }
  }
  return { box: b, width: b[2], height: b[3], ink };
}

export interface Extent { left: number; right: number; top: number; bottom: number; pixels: number }
export function inkExtent(m: InkMask): Extent | null {
  let left = Infinity;
  let right = -Infinity;
  let top = Infinity;
  let bottom = -Infinity;
  let pixels = 0;
  for (let y = 0; y < m.height; y++) {
    for (let x = 0; x < m.width; x++) {
      if (!m.ink[y * m.width + x]) continue;
      pixels++;
      left = Math.min(left, x);
      right = Math.max(right, x);
      top = Math.min(top, y);
      bottom = Math.max(bottom, y);
    }
  }
  return pixels ? { left, right, top, bottom, pixels } : null;
}

export interface Shape { left: number; right: number; top: number; bottom: number; pixels: number }
export function inkShapes(m: InkMask): Shape[] {
  const seen = new Uint8Array(m.ink.length);
  const shapes: Shape[] = [];
  for (let start = 0; start < m.ink.length; start++) {
    if (!m.ink[start] || seen[start]) continue;
    const s: Shape = { left: Infinity, right: -Infinity, top: Infinity, bottom: -Infinity, pixels: 0 };
    const stack = [start];
    seen[start] = 1;
    while (stack.length) {
      const i = stack.pop()!;
      const x = i % m.width;
      const y = (i - x) / m.width;
      s.pixels++;
      s.left = Math.min(s.left, x);
      s.right = Math.max(s.right, x);
      s.top = Math.min(s.top, y);
      s.bottom = Math.max(s.bottom, y);
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx;
          const ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= m.width || ny >= m.height) continue;
          const j = ny * m.width + nx;
          if (m.ink[j] && !seen[j]) {
            seen[j] = 1;
            stack.push(j);
          }
        }
      }
    }
    shapes.push(s);
  }
  return shapes;
}

function sideCoverage(m: InkMask, s: Shape): { top: number; bottom: number; left: number; right: number } {
  const inked = (x: number, y: number): boolean => m.ink[y * m.width + x] === 1;
  const across = (y0: number, y1: number): number => {
    let n = 0;
    for (let x = s.left; x <= s.right; x++) if (inked(x, y0) || inked(x, y1)) n++;
    return n / (s.right - s.left + 1);
  };
  const down = (x0: number, x1: number): number => {
    let n = 0;
    for (let y = s.top; y <= s.bottom; y++) if (inked(x0, y) || inked(x1, y)) n++;
    return n / (s.bottom - s.top + 1);
  };
  return {
    top: across(s.top, Math.min(s.top + 1, s.bottom)),
    bottom: across(s.bottom, Math.max(s.bottom - 1, s.top)),
    left: down(s.left, Math.min(s.left + 1, s.right)),
    right: down(s.right, Math.max(s.right - 1, s.left)),
  };
}

export function missingGlyphBoxes(m: InkMask, capHeight: number): Shape[] {
  return inkShapes(m).filter((s) => {
    const w = s.right - s.left + 1;
    const h = s.bottom - s.top + 1;
    if (h < 0.4 * capHeight || w < 0.3 * h) return false;
    const c = sideCoverage(m, s);
    return c.top >= 0.7 && c.bottom >= 0.7 && c.left >= 0.7 && c.right >= 0.7;
  });
}

export function arabicRunFailures(pic: Picture, regions: Regions): string[] {
  const line: Box = [regions.latin[0], regions.latin[1], regions.arabic[0] + regions.arabic[2] - regions.latin[0], regions.latin[3]];
  const ground = commonestColor(pic, clampedBox(pic, line));
  const latin = inkExtent(inkIn(pic, regions.latin, ground));
  if (!latin) throw Error(`the screenshot holds no ink where "Paid" is drawn (${JSON.stringify(regions.latin)}): the probe's device pixels and the screenshot's don't line up`);
  const capHeight = latin.bottom - latin.top + 1;
  const baseline = latin.bottom;
  const mask = inkIn(pic, regions.arabic, ground);
  const where = `the Arabic run ${JSON.stringify(ARABIC_RUN)} between "in" and "and" on the third line (device px ${JSON.stringify(mask.box)})`;
  const failures: string[] = [];
  const run = inkExtent(mask);
  if (!run) return [`${where} holds no ink`];
  const boxes = missingGlyphBoxes(mask, capHeight);
  if (boxes.length) {
    failures.push(`${where} draws ${boxes.length} missing-glyph box${boxes.length === 1 ? '' : 'es'} (shapes whose four sides are each at least 70% ink): ${JSON.stringify(boxes.map((s) => [mask.box[0] + s.left, mask.box[1] + s.top, s.right - s.left + 1, s.bottom - s.top + 1]))}`);
  }
  const span = run.right - run.left + 1;
  if (span < 0.5 * mask.width) failures.push(`${where} is inked across ${span} of its ${mask.width} px, under half`);
  const descent = run.bottom - baseline;
  if (descent < 0.15 * capHeight) {
    failures.push(`${where} reaches ${descent} px below the baseline of "Paid" (cap height ${capHeight} px); Noto Sans Arabic's final ر and ي fall at least 15% of the cap height below it`);
  }
  const rise = baseline - run.top;
  if (rise < 0.6 * capHeight) {
    failures.push(`${where} rises ${rise} px above the baseline of "Paid" (cap height ${capHeight} px); Noto Sans Arabic's ا and ل reach at least 60% of the cap height`);
  }
  return failures;
}
