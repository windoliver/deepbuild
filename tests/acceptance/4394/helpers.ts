import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { copyFileSync, existsSync, linkSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, utimesSync, writeFileSync } from 'node:fs';
import { availableParallelism, loadavg } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { inflateSync } from 'node:zlib';
import { expect } from 'vitest';

export type Obj = { [key: string]: any };

const HERE = dirname(fileURLToPath(import.meta.url));
export const REPO = join(HERE, '..', '..', '..');
export const FONTS = join(REPO, 'crates', 'deep-text', 'fonts');
export const FIXTURES_1550 = join(REPO, 'tests', 'acceptance', '1550', 'fixtures');
export const CAPTION_417 = join(REPO, 'tests', 'acceptance', '417', 'fixtures', 'caption.json');

export const FACE_FILES = [
  'Inter-Regular.ttf', 'Inter-Medium.ttf', 'Inter-SemiBold.ttf', 'InterVariable.ttf', 'JetBrainsMono-Regular.ttf',
  'JetBrainsMono-Medium.ttf', 'STIXTwoMath-Regular.ttf', 'Caveat-Regular.ttf', 'NotoSansSC-Regular.otf',
  'NotoSansArabic-Regular.ttf', 'NotoEmoji-Regular.ttf',
] as const;
export const DORMANT_IN_LATIN = ['NotoSansSC-Regular.otf', 'NotoEmoji-Regular.ttf'] as const;

export const BINARIES = [
  { crate: 'deep-app', bin: 'deep-app' },
  { crate: 'deep-show', bin: 'deep-show' },
  { crate: 'deep-replica', bin: 'deep-replica' },
  { crate: 'deep-marks-render', bin: 'deep-canvas-render' },
] as const;

export const SHRINK_BYTES = 13_000_000;
export const LOAD_BUDGET_MS = 5;
export const REFERENCE_MACS = ['Mac15,7', 'Mac15,12', 'Mac17,10', 'Mac18,1'];

export const sha256 = (bytes: Uint8Array | string): string => createHash('sha256').update(bytes).digest('hex');
export const shown = (v: unknown): string => (JSON.stringify(v) ?? String(v)).slice(0, 1500);

export const targetDir = (): string => process.env['CARGO_TARGET_DIR'] ?? join(REPO, 'target');
export const workDir = (): string => {
  const dir = join(targetDir(), 'acceptance-4394');
  mkdirSync(dir, { recursive: true });
  return dir;
};

export function freshDir(prefix: string): string {
  const dir = join(workDir(), 'run', `${prefix}-${randomBytes(4).toString('hex')}`);
  mkdirSync(dir, { recursive: true });
  return dir;
}

function git(args: string[]): string {
  const r = spawnSync('git', args, { cwd: REPO, encoding: 'utf8', maxBuffer: 1 << 30 });
  if (r.status !== 0) throw Error(`BLOCKED: git ${args.join(' ')} failed: ${r.stderr}`);
  return r.stdout;
}

export const mergeBase = (): string => git(['merge-base', 'HEAD', 'origin/main']).trim();

function cargoBuild(cwd: string, target: string, args: string[]): string {
  const r = spawnSync('cargo', ['build', '--locked', ...args], {
    cwd, encoding: 'utf8', maxBuffer: 1 << 28, timeout: 3 * 3_600_000, env: { ...process.env, CARGO_TARGET_DIR: target },
  });
  if (r.error) return `cargo could not run: ${r.error.message}`;
  if (r.status === 0) return '';
  return `cargo build --locked ${args.join(' ')} failed:\n${(r.stderr ?? '').split('\n').filter((l) => !/Compiling|Blocking|Download/.test(l)).join('\n').slice(-3000)}`;
}

export interface Side { name: 'head' | 'base'; src: string; target: string; commit: string }

export function headSide(): Side {
  return { name: 'head', src: REPO, target: targetDir(), commit: git(['rev-parse', 'HEAD']).trim() };
}

export function baseSide(): Side {
  const commit = mergeBase();
  const root = join(workDir(), 'base', commit);
  const src = join(root, 'src');
  if (!existsSync(join(src, '.extracted'))) {
    rmSync(src, { recursive: true, force: true });
    mkdirSync(src, { recursive: true });
    const tar = join(root, 'src.tar');
    git(['archive', '--format=tar', '-o', tar, commit]);
    const r = spawnSync('tar', ['-xf', tar, '-C', src], { encoding: 'utf8' });
    if (r.status !== 0) throw Error(`BLOCKED: the merge base's sources can't be extracted: ${r.stderr}`);
    rmSync(tar, { force: true });
    writeFileSync(join(src, '.extracted'), commit);
  }
  return { name: 'base', src, target: join(root, 'target'), commit };
}

export const binPath = (side: Side, bin: string): string => join(side.target, 'debug', bin);

export function buildOn(side: Side, targets: { crate: string; bin: string; features?: string }[]): void {
  const plain = targets.filter((t) => !t.features);
  const errors: string[] = [];
  if (plain.length) errors.push(cargoBuild(side.src, side.target, plain.flatMap((t) => ['-p', t.crate, '--bin', t.bin])));
  for (const t of targets.filter((x) => x.features)) errors.push(cargoBuild(side.src, side.target, ['-p', t.crate, '--bin', t.bin, '--features', t.features!]));
  const failed = errors.filter((e) => e !== '');
  expect(failed, `BLOCKED: the ${side.name} side (${side.commit}) builds ${targets.map((t) => t.bin).join(', ')}`).toEqual([]);
}

export function strippedSize(exe: string): number {
  const out = join(workDir(), 'stripped', `${basename(exe)}-${sha256(exe).slice(0, 8)}`);
  mkdirSync(dirname(out), { recursive: true });
  const r = spawnSync('strip', ['-o', out, exe], { encoding: 'utf8' });
  if (r.status !== 0) throw Error(`BLOCKED: strip -o ${out} ${exe} failed: ${r.stderr}`);
  const size = statSync(out).size;
  rmSync(out, { force: true });
  return size;
}

export function shrinkProblems(sizes: { bin: string; base: number; head: number }[]): string[] {
  return sizes.flatMap(({ bin, base, head }) => (base - head >= SHRINK_BYTES
    ? []
    : [`${bin}: stripped ${base} bytes at the base and ${head} now, ${base - head} smaller, under ${SHRINK_BYTES}`]));
}

export const baseFontBytes = (side: Side, file: string): Buffer => readFileSync(join(side.src, 'crates', 'deep-text', 'fonts', file));

export function probeOf(font: Buffer): Buffer {
  const at = Math.floor(font.length / 2);
  return font.subarray(at, at + 4096);
}

export function occurrences(haystack: Buffer, needle: Buffer): number {
  let n = 0;
  for (let at = haystack.indexOf(needle); at >= 0; at = haystack.indexOf(needle, at + 1)) n += 1;
  return n;
}

export function filesUnder(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...filesUnder(path));
    else if (entry.isFile()) out.push(path);
  }
  return out;
}

export interface Shipped { file: string; copies: string[] }

export function copiesShipped(folder: string, fonts: Map<string, Buffer>): Shipped[] {
  const files = filesUnder(folder).map((path) => ({ path, bytes: readFileSync(path) }));
  return [...fonts].map(([file, font]) => {
    const digest = sha256(font);
    const probe = probeOf(font);
    const copies: string[] = [];
    for (const f of files) {
      if (f.bytes.length === font.length && sha256(f.bytes) === digest) copies.push(f.path);
      else for (let i = occurrences(f.bytes, probe); i > 0; i -= 1) copies.push(`${f.path} (inside)`);
    }
    return { file, copies };
  });
}

export const onceProblems = (shipped: Shipped[]): string[] =>
  shipped.filter((s) => s.copies.length !== 1).map((s) => `${s.file} ships ${s.copies.length} times: ${s.copies.join(', ') || 'nowhere'}`);

export interface Pack { dir: string; exe: string; fonts: string }

export function packBeside(exe: string, prefix: string): Pack {
  const dir = freshDir(prefix);
  const linked = join(dir, basename(exe));
  linkSync(exe, linked);
  const fonts = join(dir, 'fonts');
  mkdirSync(fonts);
  for (const file of FACE_FILES) copyFileSync(join(FONTS, file), join(fonts, file));
  return { dir, exe: linked, fonts };
}

const LONG_AGO = new Date('2020-01-01T00:00:00Z');
export function markUnread(file: string): void {
  utimesSync(file, LONG_AGO, statSync(file).mtime);
}
export const wasRead = (file: string): boolean => statSync(file).atimeMs > LONG_AGO.getTime() + 1000;

export function tamper(file: string): void {
  const bytes = readFileSync(file);
  const at = Math.floor(bytes.length / 2);
  bytes[at] = bytes[at]! ^ 0xff;
  writeFileSync(file, bytes);
}

export interface Region { kind: string; path: string; vsize: string; resident: string }

export function mappedRegions(pid: number): Region[] {
  const r = spawnSync('vmmap', ['-wide', String(pid)], { encoding: 'utf8', maxBuffer: 1 << 28 });
  if (r.status !== 0) throw Error(`BLOCKED: vmmap ${pid} failed: ${r.stderr}`);
  return r.stdout.split('\n').flatMap((line) => {
    const m = /^(.+?)\s+[0-9a-f]+-[0-9a-f]+\s+\[\s*(\S+)\s+(\S+)[^\]]*\]\s+\S+\s+SM=\S+\s+(.*)$/.exec(line);
    return m ? [{ kind: m[1]!.trim(), vsize: m[2]!, resident: m[3]!, path: m[4]!.trim() }] : [];
  });
}

export const residentBytes = (size: string): number => {
  const m = /^([\d.]+)([KMG]?)$/.exec(size);
  if (!m) return Number.NaN;
  return Math.round(Number(m[1]) * ({ '': 1, K: 1024, M: 1024 ** 2, G: 1024 ** 3 } as Record<string, number>)[m[2]!]!);
};

export function readingContext(): { load: number; cores: number; model: string } {
  const model = spawnSync('sysctl', ['-n', 'hw.model'], { encoding: 'utf8' }).stdout.trim();
  return { load: loadavg()[0]!, cores: availableParallelism(), model };
}

export function judgeLoadTime(ms: number, ctx: { load: number; cores: number; model: string }): { outcome: 'PASS' | 'FAIL' | 'INCONCLUSIVE'; why: string } {
  const at = `${ms.toFixed(3)} ms (budget < ${LOAD_BUDGET_MS} ms) at one-minute load ${ctx.load.toFixed(2)} on ${ctx.cores} cores, ${ctx.model}`;
  if (!REFERENCE_MACS.includes(ctx.model)) return { outcome: 'INCONCLUSIVE', why: `not a reference Mac: ${at}` };
  if (ctx.load >= ctx.cores / 2) return { outcome: 'INCONCLUSIVE', why: `the machine is loaded: ${at}` };
  return ms < LOAD_BUDGET_MS ? { outcome: 'PASS', why: at } : { outcome: 'FAIL', why: at };
}

export function caption(text: string, lang?: string): Obj {
  const doc = JSON.parse(readFileSync(CAPTION_417, 'utf8')) as Obj;
  doc.items.caption.params.text = text;
  if (lang) doc.items.caption.params.lang = lang;
  else delete doc.items.caption.params.lang;
  return doc;
}

export interface Ran { status: number | null; answers: Obj[]; stderr: string }

export function raster(exe: string, lines: Obj[]): Ran {
  const r = spawnSync(exe, ['raster'], {
    cwd: REPO, input: `${lines.map((l) => JSON.stringify(l)).join('\n')}\n`, encoding: 'utf8', maxBuffer: 1 << 30, timeout: 600_000, killSignal: 'SIGKILL',
  });
  if (r.error) throw Error(`BLOCKED: ${exe} raster: ${r.error.message}`);
  const answers = r.stdout.split('\n').filter((l) => l !== '').map((l) => { try { return JSON.parse(l) as Obj; } catch { return { unparsed: l }; } });
  return { status: r.status, answers, stderr: r.stderr ?? '' };
}

export const glyphFonts = (answer: Obj): (string | null)[] =>
  ((answer?.texts?.caption?.glyphs ?? []) as Obj[]).map((g) => (typeof g.font === 'string' ? g.font : null));

export const faceNames = (answer: Obj): (string | null)[] => glyphFonts(answer).map((f) => (f === null ? null : basename(f)));

export function refusalProblems(run: Ran, line: number, file: string): string[] {
  const answer = run.answers[line];
  if (answer?.ok === false && answer.code === 'font_refused' && answer.file === file) return [];
  if (answer === undefined && run.status !== 0 && run.stderr.includes(file)) return [];
  if (answer?.ok === true) {
    const fonts = [...new Set(glyphFonts(answer))];
    return [`line ${line} was drawn, not refused, from ${fonts.map(String).join(', ')}`];
  }
  return [`line ${line} answered ${shown(answer)} (exit ${run.status}), not a refusal naming ${file}: ${run.stderr.slice(-400)}`];
}

export const loadedFaces = (answer: Obj): { file: string; ms: number }[] =>
  Array.isArray(answer?.fonts_loaded) ? (answer.fonts_loaded as Obj[]).map((f) => ({ file: String(f.file), ms: Number(f.ms) })) : [];

export interface Image { width: number; height: number; rgba: Uint8Array }

export function decodePng(file: Buffer): Image {
  let at = 8;
  let width = 0; let height = 0; let color = 0;
  const data: Buffer[] = [];
  while (at < file.length) {
    const length = file.readUInt32BE(at);
    const type = file.toString('latin1', at + 4, at + 8);
    const body = file.subarray(at + 8, at + 8 + length);
    if (type === 'IHDR') { width = body.readUInt32BE(0); height = body.readUInt32BE(4); color = body[9]!; }
    else if (type === 'IDAT') data.push(body);
    else if (type === 'IEND') break;
    at += 12 + length;
  }
  const channels = color === 6 ? 4 : 3;
  const stride = width * channels;
  const raw = inflateSync(Buffer.concat(data));
  const rgba = new Uint8Array(width * height * 4);
  let prev = new Uint8Array(stride);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)]!;
    const line = new Uint8Array(raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1)));
    for (let i = 0; i < stride; i++) {
      const a = i >= channels ? line[i - channels]! : 0;
      const b = prev[i]!;
      const c = i >= channels ? prev[i - channels]! : 0;
      const p = a + b - c;
      const paeth = Math.abs(p - a) <= Math.abs(p - b) && Math.abs(p - a) <= Math.abs(p - c) ? a : Math.abs(p - b) <= Math.abs(p - c) ? b : c;
      const add = [0, a, b, (a + b) >> 1, paeth][filter]!;
      line[i] = (line[i]! + add) & 255;
    }
    for (let x = 0; x < width; x++) {
      const o = (y * width + x) * 4;
      for (let k = 0; k < 3; k++) rgba[o + k] = line[x * channels + k]!;
      rgba[o + 3] = channels === 4 ? line[x * channels + 3]! : 255;
    }
    prev = line;
  }
  return { width, height, rgba };
}

export const pixelHash = (png: string): string => {
  const image = decodePng(readFileSync(png));
  return sha256(Buffer.concat([Buffer.from(`${image.width}x${image.height}:`), Buffer.from(image.rgba)]));
};

const started = new Set<number>();
export function stopStarted(): void {
  for (const pid of started) try { process.kill(pid, 'SIGKILL'); } catch { started.delete(pid); }
  started.clear();
}

export class Replica {
  private buffer = '';
  private waiting: ((line: Obj) => void)[] = [];
  private constructor(readonly child: ChildProcess) {
    child.stdout!.setEncoding('utf8').on('data', (d: string) => {
      this.buffer += d;
      for (let i = this.buffer.indexOf('\n'); i >= 0; i = this.buffer.indexOf('\n')) {
        const text = this.buffer.slice(0, i);
        this.buffer = this.buffer.slice(i + 1);
        let line: Obj;
        try { line = JSON.parse(text) as Obj; } catch { line = { unparsed: text }; }
        this.waiting.shift()?.(line);
      }
    });
    child.on('exit', () => { for (const wake of this.waiting.splice(0)) wake({ exited: true }); });
  }
  get pid(): number { return this.child.pid!; }

  static async start(exe: string): Promise<Replica> {
    const dir = freshDir('replica');
    const home = join(dir, 'h');
    const out = join(dir, 'out');
    mkdirSync(home); mkdirSync(out);
    const env: NodeJS.ProcessEnv = {};
    for (const [k, v] of Object.entries(process.env)) if (!k.startsWith('DEEP_')) env[k] = v;
    Object.assign(env, { HOME: home, XDG_CONFIG_HOME: join(home, '.config'), LC_ALL: 'C' });
    const child = spawn(exe, ['--out', out], { cwd: REPO, env, stdio: ['pipe', 'pipe', 'ignore'] });
    if (child.pid) started.add(child.pid);
    const replica = new Replica(child);
    const ready = await replica.next(180_000);
    expect(ready.ready, `BLOCKED: ${exe} says {"ready": true}: ${shown(ready)}`).toBe(true);
    return replica;
  }
  private next(ms: number): Promise<Obj> {
    return new Promise((resolve) => {
      // deadline: cleared by the replica's next reply line, so a hang becomes a result
      const timer = setTimeout(() => resolve({ timedOut: ms }), ms);
      this.waiting.push((line) => { clearTimeout(timer); resolve(line); });
    });
  }
  async must(args: Obj): Promise<Obj> {
    const answer = this.next(180_000);
    this.child.stdin!.write(`${JSON.stringify(args)}\n`);
    const reply = await answer;
    expect(reply.ok, `${String(args.call)}: ${shown(reply)}`).toBe(true);
    return reply;
  }
  stop(): void {
    try { this.child.stdin!.end(); } catch { started.delete(this.pid); }
    try { process.kill(this.pid, 'SIGKILL'); } catch { started.delete(this.pid); }
    started.delete(this.pid);
  }
}

export class RasterProcess {
  private buffer = '';
  private waiting: ((line: Obj) => void)[] = [];
  private lines = 0;
  stderr = '';
  status: number | null = null;
  private constructor(readonly child: ChildProcess, readonly dir: string) {
    child.stdout!.setEncoding('utf8').on('data', (d: string) => {
      this.buffer += d;
      for (let i = this.buffer.indexOf('\n'); i >= 0; i = this.buffer.indexOf('\n')) {
        const text = this.buffer.slice(0, i);
        this.buffer = this.buffer.slice(i + 1);
        let line: Obj;
        try { line = JSON.parse(text) as Obj; } catch { line = { unparsed: text }; }
        this.waiting.shift()?.(line);
      }
    });
    child.stderr!.setEncoding('utf8').on('data', (d: string) => { this.stderr = (this.stderr + d).slice(-8000); });
    child.on('exit', (code) => { this.status = code; for (const wake of this.waiting.splice(0)) wake({ exited: code, stderr: this.stderr }); });
  }
  get pid(): number { return this.child.pid!; }

  static start(exe: string): RasterProcess {
    const child = spawn(exe, ['raster'], { cwd: REPO, stdio: ['pipe', 'pipe', 'pipe'] });
    if (child.pid) started.add(child.pid);
    return new RasterProcess(child, freshDir('raster'));
  }

  draw(doc: Obj, extra: Obj = {}): Promise<Obj & { png: string }> {
    this.lines += 1;
    const png = join(this.dir, `l${this.lines}.png`);
    const answer = new Promise<Obj>((resolve) => {
      // deadline: cleared by the raster process's reply line, so a hang becomes a result
      const timer = setTimeout(() => resolve({ timedOut: true }), 600_000);
      this.waiting.push((line) => { clearTimeout(timer); resolve(line); });
    });
    try { this.child.stdin!.write(`${JSON.stringify({ out: png, doc, look: 'clean', ...extra })}\n`); } catch { this.status ??= -1; }
    return answer.then((a) => ({ ...a, png }));
  }

  stop(): void {
    try { this.child.stdin!.end(); } catch { started.delete(this.pid); }
    try { process.kill(this.pid, 'SIGKILL'); } catch { started.delete(this.pid); }
    started.delete(this.pid);
  }
}

const SYSTEM_PREFIXES = ['/System/', '/usr/lib/', '/usr/share/', '/Library/Apple/', '/private/var/db/', '/private/var/folders/', '/dev/'];

export function faceMappingProblems(pid: number, files: readonly string[], pack: string): string[] {
  const regions = mappedRegions(pid);
  const problems: string[] = [];
  for (const file of files) {
    for (const r of regions.filter((x) => basename(x.path) === file)) {
      if (residentBytes(r.resident) !== 0) problems.push(`${file} has ${r.resident} resident (${r.kind}) from ${r.path}`);
    }
  }
  const ours = [...new Set(regions.map((r) => r.path).filter((p) => p.startsWith('/') && !SYSTEM_PREFIXES.some((s) => p.startsWith(s)) && !FACE_FILES.includes(basename(p) as never) && existsSync(p)))];
  for (const path of ours) {
    let bytes: Buffer;
    try { bytes = readFileSync(path); } catch { continue; }
    for (const file of files) if (occurrences(bytes, probeOf(readFileSync(join(FONTS, file)))) > 0) problems.push(`${file}'s bytes are compiled into ${basename(path)}, which the process maps`);
  }
  for (const file of files) if (wasRead(join(pack, file))) problems.push(`${file} in the pack was read`);
  return problems;
}

export function askOf(fixture: string): { question: string; option: string } {
  const created = readFileSync(fixture, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l).event).find((e: Obj) => e.kind === 'ask.created');
  return { question: created.data.question, option: created.data.options.at(-1).label };
}

export function flatten(node: Obj, into: Obj[] = []): Obj[] {
  into.push(node);
  for (const child of node.children ?? []) flatten(child, into);
  return into;
}

export async function cardShot(exe: string, fixture: string): Promise<string> {
  const { question, option } = askOf(fixture);
  const replica = await Replica.start(exe);
  try {
    const { replica: handle } = await replica.must({ call: 'launch', launch: { from: 'fixture', fixture, clock: 'virtual', size: [560, 760], scale: 2 } });
    const seen = await replica.must({ call: 'see', replica: handle, see: { scope: 'window', include: ['roles', 'names', 'bounds'] } });
    const row = flatten(seen.snapshot.tree).find((n) => n.role === 'button' && String(n.name ?? '').includes(question));
    if (row) await replica.must({ call: 'act', replica: handle, locator: { role: row.role, name: row.name }, act: { kind: 'click' } });
    await replica.must({ call: 'wait_for', replica: handle, locator: { role: 'button', name: option }, wait_for: { state: 'visible' } });
    const shot = await replica.must({ call: 'screenshot', replica: handle, screenshot: { target: 'window' } });
    return pixelHash(String(shot.path));
  } finally {
    replica.stop();
  }
}
