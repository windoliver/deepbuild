import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { chmodSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, afterEach, beforeAll, expect } from 'vitest';

export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };

const HERE = dirname(fileURLToPath(import.meta.url));
export const REPO = join(HERE, '..', '..', '..');
export const TIMEOUT = 3_600_000;

export const AC = {
  1: 'AC1 #2140.4f8e19a6',
  2: 'AC2 #2140.21467cdd',
  3: 'AC3 #2140.8adb2f55',
  4: 'AC4 #2140.ee6595b6',
  5: 'AC5 #2140.9f664c4a',
} as const;

export const show = (v: unknown): string => JSON.stringify(v)?.slice(0, 1500) ?? 'undefined';
export const sha256 = (b: Uint8Array | string): string => createHash('sha256').update(b).digest('hex');
export const isObject = (v: JsonValue | undefined): v is JsonObject => typeof v === 'object' && v !== null && !Array.isArray(v);

export function inconclusive(reason: string): never {
  expect.fail(`INCONCLUSIVE: ${reason}; this is not a pass`);
}
export function blocked(reason: string): never {
  expect.fail(`BLOCKED: ${reason}; this is not a pass`);
}

export function useBinary(name: 'deep-show' | 'deep-canvas-render'): () => string {
  let dir = '';
  let error = '';
  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), 'deep-2140-bin-'));
    const args = ['build', '--locked', '--bin', name];
    const run = spawnSync('cargo', args, { cwd: REPO, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
    if (run.error) error = `cargo could not run: ${run.error.message}`;
    else if (run.status !== 0) error = `cargo ${args.join(' ')} failed:\n${run.stderr.split('\n').filter((l) => !/Blocking waiting|Compiling|Finished|Downloaded|Downloading/.test(l)).join('\n').slice(0, 4000)}`;
    if (error === '') copyFileSync(join(REPO, 'target', 'debug', name), join(dir, name));
  }, TIMEOUT);
  afterAll(() => { if (dir) rmSync(dir, { recursive: true, force: true }); dir = ''; });
  return () => {
    expect(error, `the binary builds: cargo build --locked --bin ${name}`).toBe('');
    return join(dir, name);
  };
}

export function useTemp(tag: string): () => string {
  const made: string[] = [];
  afterEach(() => { for (const d of made.splice(0)) rmSync(d, { recursive: true, force: true }); });
  return () => {
    const d = mkdtempSync(join(tmpdir(), `deep-2140-${tag}-`));
    made.push(d);
    return d;
  };
}

function findTool(name: 'ffmpeg' | 'ffprobe'): string | null {
  const env = name === 'ffmpeg' ? process.env['DEEP_FFMPEG'] : process.env['DEEP_FFPROBE'];
  for (const c of [env, name, `/opt/homebrew/bin/${name}`, `/usr/local/bin/${name}`].filter((x): x is string => !!x)) {
    const r = spawnSync(c, ['-hide_banner', '-version'], { encoding: 'utf8' });
    if (!r.error && r.status === 0) return c;
  }
  return null;
}
let tools: { ffmpeg: string; ffprobe: string } | null | undefined;
export function ffmpegTools(): { ffmpeg: string; ffprobe: string } {
  if (tools === undefined) {
    const ffmpeg = findTool('ffmpeg');
    const ffprobe = findTool('ffprobe');
    tools = ffmpeg && ffprobe ? { ffmpeg, ffprobe } : null;
    if (tools && !/\blibx264\b/.test(spawnSync(tools.ffmpeg, ['-hide_banner', '-encoders'], { encoding: 'utf8' }).stdout ?? '')) tools = null;
  }
  if (!tools) blocked('these fixtures are made by ffmpeg (libx264 and its native AAC encoder) with ffprobe; none was found on PATH, /opt/homebrew/bin or DEEP_FFMPEG/DEEP_FFPROBE. Unblock: brew install ffmpeg');
  return tools;
}
export function ffmpeg(args: string[], input?: Buffer): Buffer {
  const t = ffmpegTools();
  return execFileSync(t.ffmpeg, ['-hide_banner', '-v', 'error', '-nostdin', ...args], { maxBuffer: 1 << 30, ...(input ? { input } : { stdio: ['ignore', 'pipe', 'pipe'] }) });
}
export function ffprobeJson(args: string[]): JsonObject {
  const t = ffmpegTools();
  return JSON.parse(execFileSync(t.ffprobe, ['-v', 'error', '-of', 'json', ...args], { encoding: 'utf8', maxBuffer: 1 << 28 })) as JsonObject;
}
export function ffmpegDecodeErrors(path: string): string {
  const t = ffmpegTools();
  return spawnSync(t.ffmpeg, ['-hide_banner', '-v', 'error', '-nostdin', '-i', path, '-f', 'null', '-'], { encoding: 'utf8' }).stderr ?? '';
}
export function ffmpegAudioSampleCount(path: string): number {
  const channels = Number((ffprobeJson(['-select_streams', 'a:0', '-show_entries', 'stream=channels', path])['streams'] as JsonObject[])[0]!['channels']);
  return ffmpeg(['-i', path, '-map', '0:a:0', '-f', 'f32le', '-']).length / 4 / channels;
}

export function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface WorkerRun { replies: JsonObject[]; stderr: string; status: number | null }
export function workerJobs(bin: string, role: 'decode-worker' | 'encode-tool', caps: string, jobs: JsonObject[]): WorkerRun {
  const run = spawnSync(bin, [role, '--caps', caps], { cwd: REPO, input: `${jobs.map((j) => JSON.stringify(j)).join('\n')}\n`, encoding: 'utf8', maxBuffer: 1 << 28, timeout: 600_000, killSignal: 'SIGKILL' });
  expect(run.error === undefined, `deep-show ${role} finished (${run.error?.message ?? ''})`).toBe(true);
  const replies = (run.stdout ?? '').split('\n').filter((l) => l !== '').map((l) => {
    const env = JSON.parse(l) as JsonObject;
    return (isObject(env['reply']) ? env['reply'] : {}) as JsonObject;
  });
  return { replies, stderr: run.stderr ?? '', status: run.status };
}

const u32 = (n: number): Buffer => { const b = Buffer.alloc(4); b.writeUInt32BE(n >>> 0); return b; };
const u64 = (n: bigint): Buffer => { const b = Buffer.alloc(8); b.writeBigUInt64BE(BigInt.asUintN(64, n)); return b; };
const box = (kind: string, ...parts: Buffer[]): Buffer => { const body = Buffer.concat(parts); return Buffer.concat([u32(8 + body.length), Buffer.from(kind, 'latin1'), body]); };
const fullBox = (kind: string, version: number, ...parts: Buffer[]): Buffer => box(kind, Buffer.from([version, 0, 0, 0]), ...parts);

export function movieWithTwoHugeEdits(mediaTime: bigint): Buffer {
  const timescale = 1000;
  const edit = Buffer.concat([u64(0x7fffffffffffffffn), u64(mediaTime), u32(0x00010000)]);
  const stbl = box('stbl',
    fullBox('stsd', 0, u32(0)),
    fullBox('stts', 0, u32(1), u32(1), u32(timescale)),
    fullBox('stsc', 0, u32(1), u32(1), u32(1), u32(1)),
    fullBox('stsz', 0, u32(0), u32(1), u32(4)),
    fullBox('stco', 0, u32(1), u32(28)));
  const trak = box('trak',
    box('edts', fullBox('elst', 1, u32(2), edit, edit)),
    box('mdia',
      fullBox('mdhd', 0, u32(0), u32(0), u32(timescale), u32(timescale), u32(0)),
      fullBox('hdlr', 0, u32(0), Buffer.from('vide'), Buffer.alloc(13)),
      box('minf', stbl)));
  const mvhd = fullBox('mvhd', 0, u32(0), u32(0), u32(timescale), u32(timescale), Buffer.alloc(80));
  return Buffer.concat([box('ftyp', Buffer.from('isom'), u32(0), Buffer.from('isom')), box('mdat', Buffer.alloc(4)), box('moov', mvhd, trak)]);
}

export function tone(path: string, samples: number, seconds?: number): void {
  const trim = seconds === undefined ? ['-af', `atrim=end_sample=${samples}`] : ['-t', String(seconds)];
  ffmpeg(['-y', '-f', 'lavfi', '-i', 'sine=frequency=440:sample_rate=44100', ...trim, '-c:a', 'aac', '-b:a', '96k', path]);
}
export function audioPackets(path: string): { pos: number; size: number }[] {
  return (ffprobeJson(['-select_streams', 'a:0', '-show_entries', 'packet=pos,size', path])['packets'] as JsonObject[])
    .map((p) => ({ pos: Number(p['pos']), size: Number(p['size']) }));
}
export function overwritePacket(path: string, out: string, index: number, seed: number): void {
  const bytes = readFileSync(path);
  const p = audioPackets(path)[index]!;
  const r = seeded(seed);
  for (let i = 0; i < p.size; i++) bytes[p.pos + i] = Math.floor(r() * 256);
  writeFileSync(out, bytes);
}

export const HD = { w: 1920, h: 1080, count: 300 } as const;
export function hdFrame(k: number): Buffer {
  const { w, h } = HD;
  const f = Buffer.alloc((w * h * 3) / 2, 128);
  for (let y = 0; y < h; y++) {
    const v = (y + 3 * k) & 255;
    f.fill(v, y * w, y * w + w / 2);
    f.fill(255 - v, y * w + w / 2, y * w + w);
  }
  return f;
}
export function encodeJob(dir: string): JsonObject {
  const frames = Array.from({ length: HD.count }, (_, k) => {
    const p = join(dir, `${String(k).padStart(3, '0')}.yuv`);
    writeFileSync(p, hdFrame(k));
    return p;
  });
  return { op: 'encode', frames, pts: frames.map((_, k) => k), timescale: 30, size: [HD.w, HD.h], out: join(dir, 'out.mp4') };
}
export function peakRssBytes(timeOutput: string): number | null {
  const m = /(\d+)\s+maximum resident set size/.exec(timeOutput);
  return m ? Number(m[1]) : null;
}
export function decodedFramesHash(path: string): string {
  return sha256(ffmpeg(['-i', path, '-map', '0:v:0', '-f', 'rawvideo', '-pix_fmt', 'yuv420p', '-']));
}
export function machine(): { model: string; os: string; build: string } {
  const sh = (cmd: string, ...args: string[]): string => { try { return execFileSync(cmd, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); } catch { return 'unknown'; } };
  return { model: sh('sysctl', '-n', 'hw.model'), os: sh('sw_vers', '-productVersion'), build: sh('sw_vers', '-buildVersion') };
}

export function movie320(path: string): void {
  ffmpeg(['-y', '-f', 'lavfi', '-i', 'testsrc2=size=320x240:rate=30', '-frames:v', '30', '-c:v', 'libx264', '-bf', '0', '-pix_fmt', 'yuv420p', path]);
}
export function zeroSizedSampleEntry(from: string, out: string): void {
  const b = readFileSync(from);
  const stsd = b.indexOf(Buffer.from('stsd'));
  const avc1 = b.indexOf(Buffer.from('avc1'), stsd);
  expect(stsd > 0 && avc1 > stsd, `fixture ${from}: an avc1 sample entry inside stsd`).toBe(true);
  expect([b.readUInt16BE(avc1 + 28), b.readUInt16BE(avc1 + 30)], `fixture ${from}: its sample entry says 320 × 240 before it is zeroed`).toEqual([320, 240]);
  b.writeUInt16BE(0, avc1 + 28);
  b.writeUInt16BE(0, avc1 + 30);
  writeFileSync(out, b);
}
export function putStore(store: string, bytes: Buffer): string {
  const h = sha256(bytes);
  mkdirSync(store, { recursive: true });
  writeFileSync(join(store, h), bytes);
  return h;
}

export const LOOK: JsonObject = {
  light: { ground: [250, 250, 248], ink: [28, 28, 30], muted: [120, 120, 128], accent: [40, 90, 200], live: [200, 120, 40] },
};
export function videoDocument(asset: string, sha: string, box: [number, number, number, number] | null): JsonObject {
  const params: JsonObject = { asset, fit: 'fill', alt: 'The #2140 suite\'s movie', frames: { start: '0s', in: 0, rate: [1, 1] }, ...(box ? { box } : {}) };
  return {
    format: 1, id: 'movie', profile: 'board', title: '#2140 movie', description: 'The #2140 acceptance tests\' document.', size: [320, 240],
    layers: { main: { writer: 'agent-a', title: 'Main', order: 'a0' } }, transport: { span: '1s' },
    items: { v: { id: 'v', kind: 'image@1', layer: 'main', name: 'Movie v', order: 'bv', params } },
    assets: { v: { sha256: sha, license: { id: 'CC0-1.0', terms: 'Public domain dedication.', shareable: true, credit: 'Test fixture made by the #2140 acceptance tests.' } } },
  };
}
export const sessionLine = (doc: JsonObject, store: string): JsonObject => ({ look: LOOK, steps: [{ doc, t: 0, frames: 2 }], store });

export function liveViewProblem(answer: JsonObject | null): string | null {
  if (process.platform !== 'darwin') return `the live view and its decode-worker-live run on macOS only; this is ${process.platform}`;
  if (answer && answer['ok'] === false && answer['code'] === 'unsupported_platform') return 'deep-canvas-render answers unsupported_platform';
  return null;
}

export interface Child { pid: number; stat: string; args: string }
export interface WatchedSession { answers: JsonObject[]; children: Child[]; workersStarted: string[] }

export function childrenOf(pid: number): Child[] {
  return execFileSync('ps', ['-A', '-o', 'pid=,ppid=,stat=,args='], { encoding: 'utf8' }).split('\n').flatMap((l) => {
    const m = /^\s*(\d+)\s+(\d+)\s+(\S+)\s*(.*)$/.exec(l);
    return m && Number(m[2]) === pid ? [{ pid: Number(m[1]), stat: m[3]!, args: m[4]! }] : [];
  });
}

export async function sessionWatchingWorkers(bin: string, dir: string, lines: JsonObject[], settleMs: number): Promise<WatchedSession> {
  const run = join(dir, 'render');
  mkdirSync(run, { recursive: true });
  const exe = join(run, 'deep-canvas-render');
  const real = join(run, 'deep-canvas-render-real');
  const log = join(run, 'workers.log');
  copyFileSync(bin, exe);
  const p = spawn(exe, ['session'], { cwd: REPO, stdio: ['pipe', 'pipe', 'pipe'] });
  renameSync(exe, real);
  writeFileSync(exe, `#!/bin/sh\nprintf '%s\\n' "$*" >> '${log}'\nexec '${real}' "$@"\n`);
  chmodSync(exe, 0o755);
  const answers: JsonObject[] = [];
  let buffered = '';
  let stderr = '';
  p.stderr.on('data', (d: Buffer) => { stderr += String(d); });
  const done = new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`deep-canvas-render session gave ${answers.length} of ${lines.length} answers in 10 minutes; stderr: ${stderr.slice(-1500)}`)), 600_000);
    p.stdout.on('data', (d: Buffer) => {
      buffered += String(d);
      for (let i = buffered.indexOf('\n'); i >= 0; i = buffered.indexOf('\n')) {
        answers.push(JSON.parse(buffered.slice(0, i)) as JsonObject);
        buffered = buffered.slice(i + 1);
      }
      if (answers.length >= lines.length) { clearTimeout(timer); resolve(); }
    });
    p.on('exit', (code) => { clearTimeout(timer); if (answers.length < lines.length) reject(new Error(`deep-canvas-render session ended (${code}) after ${answers.length} of ${lines.length} answers; stderr: ${stderr.slice(-1500)}`)); });
  });
  p.stdin.write(`${lines.map((l) => JSON.stringify(l)).join('\n')}\n`);
  try {
    await done;
    await new Promise((r) => setTimeout(r, settleMs));
    const children = childrenOf(p.pid!);
    const workersStarted = existsSync(log) ? readFileSync(log, 'utf8').split('\n').filter((l) => l.startsWith('decode-worker-live')) : [];
    return { answers, children, workersStarted };
  } finally {
    p.stdin.end();
    await new Promise<void>((resolve) => {
      if (p.exitCode !== null) return resolve();
      const kill = setTimeout(() => { p.kill('SIGKILL'); }, 30_000);
      p.on('exit', () => { clearTimeout(kill); resolve(); });
    });
  }
}

export const redactHome = (s: string): string => (process.env['HOME'] ? s.split(process.env['HOME']).join('~') : s);
