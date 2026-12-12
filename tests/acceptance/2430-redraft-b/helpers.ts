import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { loadavg } from 'node:os';
import { join } from 'node:path';
import { encodePng } from '../161/helpers.ts';
import { Mcp, outcomeOf, type Outcome } from '../1923/helpers.ts';
import { childEnv, own } from '../325/helpers.ts';
import { CLI, NODE, REPO, TOOL, file, isObject, meshArgs, none, openWorld, shaOf, show, statusOf, stored, type Json, type World } from '../125/jobs/helpers.ts';
import { GREY, OUTLINE, SKIN, type Rgb } from '../2429/helpers.ts';

export { inconclusive } from '../2429/helpers.ts';
export { character } from '../125/jobs/gltf.ts';
export { meshArgs, openWorld, statusOf, type Outcome, type World };

export const CRITERION = 'AC6 #2430.45a194d1';
export const TIMEOUT = 3_600_000;
export const LIMIT_S = 60;
export const FRAMES = 145;
export const PATIENCE_S = 900;
const RUNS = 5;
const CANVAS = 720;
const FPS = 24;
const STILL = { width: 740, height: 640 } as const;
const MAGENTA: Rgb = [255, 0, 255];
const SCALE = Math.min(592 / STILL.width, 512 / STILL.height);
const OFFSET = [Math.round(360 - (SCALE * STILL.width) / 2), Math.round(552 - SCALE * STILL.height)] as const;
const SHOW = join(REPO, 'target', 'debug', 'deep-show');
export const ACTION = 'sways from side to side with a small hop on each step, staying where it stands';

type Part = [x: number, y: number, w: number, h: number, colour: Rgb];
const FIGURE: Part[] = [
  [270, 160, 200, 400, OUTLINE],
  [320, 60, 100, 100, OUTLINE],
  [290, 180, 160, 360, GREY],
  [330, 70, 80, 80, SKIN],
];

export function stillPng(): Buffer {
  const rgba = new Uint8Array(STILL.width * STILL.height * 4);
  for (const [x0, y0, w, h, c] of FIGURE) {
    for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) rgba.set([...c, 255], (y * STILL.width + x) * 4);
  }
  return encodePng(STILL.width, STILL.height, rgba);
}

function bt709LimitedRange([r, g, b]: Rgb): [number, number, number] {
  const [red, green, blue] = [r / 255, g / 255, b / 255];
  const luma = 0.2126 * red + 0.7152 * green + 0.0722 * blue;
  return [Math.round(16 + 219 * luma), Math.round(128 + (224 * (blue - luma)) / 1.8556), Math.round(128 + (224 * (red - luma)) / 1.5748)];
}

function i420FrameOfPlacedFigureShifted(dx: number, dy: number): Buffer {
  const half = CANVAS / 2;
  const frame = Buffer.alloc((CANVAS * CANVAS * 3) / 2);
  const luma = frame.subarray(0, CANVAS * CANVAS);
  const blue = frame.subarray(CANVAS * CANVAS, CANVAS * CANVAS + half * half);
  const red = frame.subarray(CANVAS * CANVAS + half * half);
  const [y0, cb0, cr0] = bt709LimitedRange(MAGENTA);
  luma.fill(y0);
  blue.fill(cb0);
  red.fill(cr0);
  for (const [x, y, w, h, c] of FIGURE) {
    const left = Math.round(OFFSET[0] + SCALE * x) + dx;
    const top = Math.round(OFFSET[1] + SCALE * y) + dy;
    const right = Math.round(OFFSET[0] + SCALE * (x + w)) + dx;
    const bottom = Math.round(OFFSET[1] + SCALE * (y + h)) + dy;
    const [yy, cb, cr] = bt709LimitedRange(c);
    for (let row = top; row < bottom; row++) luma.fill(yy, row * CANVAS + left, row * CANVAS + right);
    for (let row = top / 2; row < bottom / 2; row++) {
      blue.fill(cb, row * half + left / 2, row * half + right / 2);
      red.fill(cr, row * half + left / 2, row * half + right / 2);
    }
  }
  return frame;
}

const toFour = (v: number): number => 4 * Math.round(v / 4);
function swayOfFrame(i: number, take: number): [number, number] {
  const phase = Math.sin((2 * Math.PI * i) / FPS);
  return [toFour((24 + 4 * take) * phase), -toFour(16 * Math.abs(phase))];
}

export function clipOnMagentaFromStill(dir: string, take: number): Buffer {
  if (!existsSync(SHOW)) throw Error(`BLOCKED: ${SHOW} is missing, whose encode tool makes the provider's H.264 clip; build deep-show first`);
  mkdirSync(dir, { recursive: true });
  const frames = Array.from({ length: FRAMES }, (_, i) => {
    const path = join(dir, `${String(i).padStart(3, '0')}.yuv`);
    writeFileSync(path, i420FrameOfPlacedFigureShifted(...swayOfFrame(i, take)));
    return path;
  });
  const out = join(dir, `clip-${take}.mp4`);
  const job = { op: 'encode', frames, pts: frames.map((_, i) => i), timescale: FPS, size: [CANVAS, CANVAS], out };
  const ran = spawnSync(SHOW, ['encode-tool', '--caps', '{}'], { cwd: REPO, input: `${JSON.stringify(job)}\n`, encoding: 'utf8', maxBuffer: 1 << 24, timeout: 600_000, killSignal: 'SIGKILL' });
  let reply: Json = {};
  try { reply = (JSON.parse((ran.stdout ?? '').split('\n')[0] ?? '') as Json).reply as Json; } catch { reply = {}; }
  if (!isObject(reply) || !isObject(reply.encoder) || !existsSync(out)) throw Error(`BLOCKED: deep-show's encode tool made no H.264 clip of ${FRAMES} frames at ${CANVAS} px: ${show(reply)} ${(ran.stderr ?? '').slice(-600)}`);
  return readFileSync(out);
}

export function providerDeliversClipForMotion(w: World, clip: Buffer): void {
  w.provider.script = (stage, body) => {
    const size = Array.isArray(body.size) ? body.size : [];
    if (stage !== 'draw' || !isObject(body.motion) || size[0] !== CANVAS || size[1] !== CANVAS) {
      return { files: {}, status: 'failed', error: `this provider is a video model: it makes one clip from a POST /v1/draw with motion on a ${CANVAS} × ${CANVAS} canvas, and got ${stage} with size ${show(body.size)} and motion ${show(body.motion)}` };
    }
    return { files: { clip } };
  };
}

export async function patientMcp(w: World): Promise<Mcp> {
  const codex = join(w.base.home, '.codex');
  mkdirSync(codex, { recursive: true });
  writeFileSync(join(codex, 'config.toml'), `[mcp_servers.deep]\ntool_timeout_sec = ${PATIENCE_S}\n`);
  const child = spawn(NODE, [CLI, 'mcp'], { cwd: w.base.repo, env: childEnv(w.base.home, { CODEX_HOME: codex }), stdio: ['pipe', 'pipe', 'ignore'] });
  own(child.pid);
  const mcp = new Mcp(child);
  const init = await mcp.begin('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'codex-acceptance-2430', version: '0' } }, 60_000).reply;
  if (!init?.result) throw Error(`BLOCKED: deep mcp refused initialize from the Codex-named client: ${show(init)}`);
  mcp.notify('notifications/initialized');
  return mcp;
}

export const jobThrough = (mcp: Mcp, args: Json): Promise<Outcome> => mcp.begin('tools/call', { name: 'deep_job', arguments: args }, PATIENCE_S * 1000).reply.then(outcomeOf);

function drawingFromStillWithMotion(w: World, still: Buffer, take: number): Json {
  return {
    op: 'run', kind: 'drawing', tool: TOOL,
    params: JSON.stringify({ prompt: `a grey-coated figure on its approved still, take ${take}`, frames: FRAMES, size: [STILL.width, STILL.height], motion: { action: ACTION, loop: false, duration: 6 } }),
    inputs: [{ name: 'reference', path: file(w, 'still.png', still) }],
  };
}

const sizeOfPng = (png: Buffer | null): string => (png && png.length >= 24 ? `${png.readUInt32BE(16)} × ${png.readUInt32BE(20)}` : 'no PNG');

async function secondsFromClipToFlipbook(w: World, mcp: Mcp, still: Buffer, clip: Buffer, take: number): Promise<number> {
  providerDeliversClipForMotion(w, clip);
  const from = { submits: w.provider.submits.length, downloads: w.provider.downloads.length };
  const r = await jobThrough(mcp, drawingFromStillWithMotion(w, still, take));
  const replied = performance.now();
  const what = `take ${take}: the drawing with motion on a ${STILL.width} × ${STILL.height} still, delivered a ${FRAMES}-frame ${CANVAS} px clip`;
  const problems: string[] = [];
  const draws = w.provider.submits.slice(from.submits).filter((s) => s.stage === 'draw');
  const asked = draws[0]?.body ?? {};
  if (draws.length !== 1 || !isObject(asked.motion) || asked.motion.action !== ACTION) problems.push(`the provider got ${draws.length} POST /v1/draw, not one asking the motion "${ACTION}": ${show({ size: asked.size, key: asked.key, motion: asked.motion }, 600)}`);
  const downloads = w.provider.downloads.slice(from.downloads).filter((d) => d.name === 'clip' && d.status === 200);
  if (downloads.length !== 1) problems.push(`the provider's clip was downloaded ${downloads.length} times, not once`);
  if (statusOf(r) !== 'done') problems.push(`the run isn't done: ${r.text.slice(0, 1500)}`);
  else {
    const sizes = Array.from({ length: FRAMES + 1 }, (_, i) => sizeOfPng(stored(w, shaOf(r, `frame.${i}`))));
    const want = `${STILL.width} × ${STILL.height}`;
    const off = sizes.slice(0, FRAMES).flatMap((s, i) => (s === want ? [] : [`frame.${i} ${s}`]));
    if (off.length || sizes[FRAMES] !== 'no PNG') problems.push(`the flipbook isn't ${FRAMES} stored frames frame.0 … frame.${FRAMES - 1} at the still's ${want}: ${off.slice(0, 5).join(', ') || `frame.${FRAMES} is ${sizes[FRAMES]}`}`);
  }
  none(problems, what);
  return (replied - downloads[0]!.done) / 1000;
}

interface IdleMark { at: number; ticks: unknown }
interface Judged { status: string; reason?: string }
interface Benchmark {
  fingerprint(): unknown;
  idleMark(): IdleMark;
  idleSince(mark: IdleMark): number | null;
  judgeLimit(input: { limit: number; runs: number[]; fingerprint: unknown; loads: { start: number; end: number }[]; idle: (number | null)[] }): Judged;
}

const coresShown = (idle: (number | null)[]): string => idle.map((c) => (c === null ? 'unread' : (c / 1000).toFixed(2))).join(', ');

export async function judgedClipSeconds(plant?: string): Promise<{ status: string; told: string }> {
  const w = await openWorld(plant ? { plant } : {});
  const mcp = await patientMcp(w);
  const still = stillPng();
  const dir = join(w.base.tmp, 'clip-frames');
  const { judgeLimit, fingerprint, idleMark, idleSince } = (await import(join(REPO, 'scripts', 'benchmark.mjs'))) as Benchmark;
  await secondsFromClipToFlipbook(w, mcp, still, clipOnMagentaFromStill(dir, 0), 0);
  const runs: number[] = [];
  const loads: { start: number; end: number }[] = [];
  const idle: (number | null)[] = [];
  for (let take = 1; take <= RUNS; take++) {
    const clip = clipOnMagentaFromStill(dir, take);
    const start = loadavg()[0]!;
    const mark = idleMark();
    runs.push(await secondsFromClipToFlipbook(w, mcp, still, clip, take));
    idle.push(idleSince(mark));
    loads.push({ start, end: loadavg()[0]! });
  }
  const v = judgeLimit({ limit: LIMIT_S, runs, fingerprint: fingerprint(), loads, idle });
  const told = `${plant ? `planted ${plant}: ` : ''}keying and registering a ${FRAMES}-frame ${CANVAS} px clip, from the clip's last byte leaving the provider to deep_job's reply: ${runs.map((x) => x.toFixed(2)).join(', ')} s against ${LIMIT_S} s, cores idle over each ${coresShown(idle)}, 1-minute loads ${loads.map((l) => `${l.start.toFixed(1)}–${l.end.toFixed(1)}`).join(', ')}: ${v.status}${v.reason ? ` (${v.reason})` : ''}`;
  console.log(`${CRITERION} ${told}`);
  return { status: v.status, told };
}
