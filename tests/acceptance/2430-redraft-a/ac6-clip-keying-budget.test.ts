import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { loadavg } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { encodePng } from '../161/helpers.ts';
import {
  CLI, NODE, REPO, TIMEOUT, TOOL, defaultScript, file, isObject, job, meshArgs, openWorld, sha256, shaOf, show, statusOf, stored, type Json, type World,
} from '../125/jobs/helpers.ts';
import { Mcp, outcomeOf, type Outcome } from '../1923/helpers.ts';
import { childEnv, own, run } from '../325/helpers.ts';

const AC6 = 'AC6 #2430.45a194d1';
const LIMIT_S = 60;
const RUNS = 5;
const FRAMES = 145;
const SIDE = 720;
const STILL = { width: 740, height: 640 } as const;
const OFFSET = [64, 40] as const;
const SHOW = join(REPO, 'target', 'debug', 'deep-show');
const CLIENT_WAIT_S = 1000;
const HUB_WAIT_S = 55;
const ACTION = 'sways from foot to foot, bobbing on each step';

type Rgb = [number, number, number];
type Rect = [x: number, y: number, w: number, h: number, colour: Rgb];
const GROUND: Rgb = [255, 0, 255];
const FIGURE: Rect[] = [[270, 100, 200, 460, [100, 60, 30]], [290, 120, 160, 420, [196, 196, 196]], [310, 140, 120, 100, [230, 190, 160]]];

interface IdleMark { at: number; ticks: unknown }
interface Judged { status: string; reason?: string }
interface Benchmark {
  fingerprint(): unknown;
  idleMark(): IdleMark;
  idleSince(mark: IdleMark): number | null;
  judgeLimit(input: { limit: number; runs: number[]; fingerprint: unknown; loads: { start: number; end: number }[]; idle: (number | null)[] }): Judged;
}

function stillPng(): Buffer {
  const rgba = new Uint8Array(STILL.width * STILL.height * 4);
  for (const [x0, y0, w, h, c] of FIGURE) for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) rgba.set([...c, 255], (y * STILL.width + x) * 4);
  return encodePng(STILL.width, STILL.height, rgba);
}

function bt709Limited([r, g, b]: Rgb): Rgb {
  const [red, green, blue] = [r / 255, g / 255, b / 255];
  const y = 0.2126 * red + 0.7152 * green + 0.0722 * blue;
  return [Math.round(16 + 219 * y), Math.round(128 + (224 * (blue - y)) / 1.8556), Math.round(128 + (224 * (red - y)) / 1.5748)];
}

function placedStillI420(dx: number, dy: number): Buffer {
  const luma = SIDE * SIDE;
  const half = SIDE / 2;
  const planes = Buffer.alloc((luma * 3) / 2);
  const paint = (x: number, y: number, w: number, h: number, c: Rgb): void => {
    const [Y, U, V] = bt709Limited(c);
    for (let row = y; row < y + h; row++) planes.fill(Y, row * SIDE + x, row * SIDE + x + w);
    for (let row = y / 2; row < (y + h) / 2; row++) {
      planes.fill(U, luma + row * half + x / 2, luma + row * half + (x + w) / 2);
      planes.fill(V, luma + luma / 4 + row * half + x / 2, luma + luma / 4 + row * half + (x + w) / 2);
    }
  };
  paint(0, 0, SIDE, SIDE, GROUND);
  for (const [x, y, w, h, c] of FIGURE) paint(OFFSET[0] + (x * 4) / 5 + dx, OFFSET[1] + (y * 4) / 5 + dy, (w * 4) / 5, (h * 4) / 5, c);
  return planes;
}

function swayAt(k: number, period: number): [number, number] {
  const s = Math.sin((2 * Math.PI * k) / period);
  return [8 * Math.round(2 * s) || 0, s > 0.5 ? -8 : 0];
}

async function encodedClip(dir: string, period: number): Promise<Buffer> {
  mkdirSync(dir, { recursive: true });
  const written = new Map<string, string>();
  const frames = Array.from({ length: FRAMES }, (_, k) => {
    const [dx, dy] = swayAt(k, period);
    const name = `${dx}_${dy}.yuv`;
    if (!written.has(name)) {
      writeFileSync(join(dir, name), placedStillI420(dx, dy));
      written.set(name, join(dir, name));
    }
    return written.get(name)!;
  });
  const out = join(dir, 'clip.mp4');
  const encode = { op: 'encode', frames, pts: frames.map((_, k) => k), timescale: 24, size: [SIDE, SIDE], out };
  const ran = await run(SHOW, ['encode-tool', '--caps', '{}'], { input: `${JSON.stringify(encode)}\n`, timeoutMs: 300_000 });
  expect(ran.code === 0 && existsSync(out), `deep-show encode-tool made the ${FRAMES}-frame clip: exit ${ran.code}, ${ran.stdout.slice(0, 600)} ${ran.stderr.slice(0, 600)}`).toBe(true);
  return readFileSync(out);
}

async function clientWaitingPastTheHub(w: World): Promise<Mcp> {
  const codexHome = join(w.base.home, '.codex');
  mkdirSync(codexHome, { recursive: true });
  writeFileSync(join(codexHome, 'config.toml'), `[mcp_servers.deep]\ntool_timeout_sec = ${CLIENT_WAIT_S}\n`);
  const child = spawn(NODE, [CLI, 'mcp'], { cwd: w.base.repo, env: childEnv(w.base.home, { CODEX_HOME: codexHome }), stdio: ['pipe', 'pipe', 'ignore'] });
  own(child.pid);
  const mcp = new Mcp(child);
  const init = await mcp.begin('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'codex-mcp-client', version: '0' } }, 60_000).reply;
  expect(init?.result, `deep mcp took the initialize of a client named codex-mcp-client: ${show(init)}`).toBeDefined();
  mcp.notify('notifications/initialized');
  return mcp;
}

const jobThrough = (mcp: Mcp, args: Json): Promise<Outcome> => mcp.begin('tools/call', { name: 'deep_job', arguments: args }, (CLIENT_WAIT_S + 60) * 1000).reply.then(outcomeOf);

const drawingWithMotion = (still: string, prompt: string): Json => ({
  op: 'run', kind: 'drawing', tool: TOOL,
  params: JSON.stringify({ prompt, frames: FRAMES, size: [STILL.width, STILL.height], motion: { action: ACTION, loop: false, duration: 6 } }),
  inputs: [{ name: 'reference', path: still }],
});

const pngSize = (png: Buffer): [number, number] => (png.subarray(1, 4).toString('latin1') === 'PNG' ? [png.readUInt32BE(16), png.readUInt32BE(20)] : [0, 0]);

function flipbookProblems(w: World, r: Outcome, clip: Buffer): string[] {
  const out: string[] = [];
  const names = Object.keys(isObject(r.value.outputs) ? r.value.outputs : {});
  const frames = names.filter((n) => /^frame\.\d+$/.test(n));
  const wanted = Array.from({ length: FRAMES }, (_, i) => `frame.${i}`);
  if (frames.length !== FRAMES || !wanted.every((n) => frames.includes(n))) out.push(`its outputs hold ${frames.length} frames, not frame.0 … frame.${FRAMES - 1}: ${show(names.slice(0, 12))}`);
  if (shaOf(r, 'clip') !== sha256(clip)) out.push(`its clip output is ${shaOf(r, 'clip') || 'missing'}, not the delivered clip ${sha256(clip)}`);
  const unstored = wanted.filter((n) => !stored(w, shaOf(r, n)));
  if (unstored.length) out.push(`the evidence store holds none of ${unstored.length} frames, first ${unstored.slice(0, 3).join(', ')}`);
  for (const n of ['frame.0', `frame.${FRAMES - 1}`]) {
    const png = stored(w, shaOf(r, n));
    const [width, height] = png ? pngSize(png) : [0, 0];
    if (png && (width !== STILL.width || height !== STILL.height)) out.push(`${n} is ${width} × ${height}, not the still's ${STILL.width} × ${STILL.height}`);
  }
  return out;
}

async function secondsKeyingAClip(w: World, client: Mcp, still: string, clip: Buffer, prompt: string): Promise<number> {
  const from = { submits: w.provider.submits.length, downloads: w.provider.downloads.length };
  w.provider.script = (stage, body) => (stage === 'draw' && body.prompt === prompt
    ? { files: { clip } }
    : { files: {}, status: 'failed', error: `this provider holds a clip only for the draw "${prompt}", not ${stage} ${show(body.prompt)}` });
  const r = await jobThrough(client, drawingWithMotion(still, prompt));
  const replied = performance.now();
  const draws = w.provider.submits.slice(from.submits).filter((s) => s.stage === 'draw');
  const fetched = w.provider.downloads.slice(from.downloads).filter((d) => d.name === 'clip' && d.status === 200);
  expect(statusOf(r), `the drawing with motion "${prompt}" is done: ${r.text.slice(0, 1500)}`).toBe('done');
  expect(draws.length, `"${prompt}" made one POST /v1/draw of its own, so it was no cache hit`).toBe(1);
  expect(fetched.length, `"${prompt}" downloaded its clip once`).toBe(1);
  expect(flipbookProblems(w, r, clip), `"${prompt}" stored its ${FRAMES}-frame flipbook at the still's size`).toEqual([]);
  return (replied - fetched[0]!.done) / 1000;
}

const coresShown = (idle: (number | null)[]): string => idle.map((c) => (c === null ? 'unread' : (c / 1000).toFixed(2))).join(', ');

async function judgedClipKeying(plant?: string): Promise<{ status: string; told: string }> {
  const w = await openWorld(plant ? { plant } : {});
  const client = await clientWaitingPastTheHub(w);
  const still = file(w, 'still-740x640.png', stillPng());
  const clips: Buffer[] = [];
  for (let take = 0; take <= RUNS; take++) clips.push(await encodedClip(join(w.base.tmp, `clip-${take}`), 20 + 2 * take));
  const { judgeLimit, fingerprint, idleMark, idleSince } = (await import(join(REPO, 'scripts', 'benchmark.mjs'))) as Benchmark;
  const who = plant ?? 'unplanted';
  await secondsKeyingAClip(w, client, still, clips[0]!, `a sentry in a brown coat, ${who}, warm-up`);
  const runs: number[] = [];
  const loads: { start: number; end: number }[] = [];
  const idle: (number | null)[] = [];
  for (let take = 1; take <= RUNS; take++) {
    const start = loadavg()[0]!;
    const mark = idleMark();
    runs.push(await secondsKeyingAClip(w, client, still, clips[take]!, `a sentry in a brown coat, ${who}, run ${take}`));
    idle.push(idleSince(mark));
    loads.push({ start, end: loadavg()[0]! });
  }
  const v = judgeLimit({ limit: LIMIT_S, runs, fingerprint: fingerprint(), loads, idle });
  const told = `${plant ? `planted ${plant}: ` : ''}seconds from a ${FRAMES}-frame ${SIDE} × ${SIDE} clip's last byte leaving the provider to deep_job's reply with its ${STILL.width} × ${STILL.height} flipbook stored: ${runs.map((x) => x.toFixed(2)).join(', ')} s against ${LIMIT_S} s, cores idle over each ${coresShown(idle)}, 1-minute loads ${loads.map((l) => `${l.start.toFixed(1)}–${l.end.toFixed(1)}`).join(', ')}: ${v.status}${v.reason ? ` (${v.reason})` : ''}`;
  console.log(`${AC6} ${told}`);
  return { status: v.status, told };
}

describe(`${AC6} budget on the reference Mac: keying and registering a ${FRAMES}-frame clip of ${SIDE} px takes under ${LIMIT_S} s off the UI thread, judged by scripts/benchmark.mjs judgeLimit`, () => {
  it(`${AC6} the timing world's client gets deep_job's reply past deep mcp's ${HUB_WAIT_S} s wait: a mesh job its provider holds 70 s answers done to a client named codex-mcp-client with tool_timeout_sec ${CLIENT_WAIT_S}, while the plain client is told the hub did not answer in time`, async () => {
    const w = await openWorld();
    const client = await clientWaitingPastTheHub(w);
    w.provider.script = (stage, body) => ({ ...defaultScript(stage, body), polls: [{ retryAfter: 35 }, { retryAfter: 35 }] });
    const t0 = performance.now();
    const timed = (o: Promise<Outcome>): Promise<{ r: Outcome; s: number }> => o.then((r) => ({ r, s: (performance.now() - t0) / 1000 }));
    const [plain, waited] = await Promise.all([
      timed(job(w, meshArgs('a lamplighter the provider keeps 70 s, asked by the plain client'))),
      timed(jobThrough(client, meshArgs('a lamplighter the provider keeps 70 s, asked by the Codex client'))),
    ]);
    console.log(`${AC6} plain client: ${statusOf(plain.r) || 'no status'} after ${plain.s.toFixed(1)} s; codex-mcp-client: ${statusOf(waited.r) || 'no status'} after ${waited.s.toFixed(1)} s`);
    expect(plain.r.text, `the plain client's call is cut at deep mcp's wait: ${plain.r.text.slice(0, 600)}`).toContain('did not answer in time');
    expect(plain.s, 'the plain client was cut no sooner than deep mcp\'s wait').toBeGreaterThanOrEqual(HUB_WAIT_S);
    expect(statusOf(waited.r), `the Codex client's mesh job is done: ${waited.r.text.slice(0, 1200)}`).toBe('done');
    expect(waited.s, 'the Codex client\'s reply came after deep mcp\'s wait').toBeGreaterThan(HUB_WAIT_S);
  }, TIMEOUT);

  it(`${AC6} a drawing with motion keys and registers a ${FRAMES}-frame ${SIDE} × ${SIDE} clip into a ${STILL.width} × ${STILL.height} flipbook in under ${LIMIT_S} s, from the clip's last byte at the provider to deep_job's reply, five runs after a warm-up`, async () => {
    const { status, told } = await judgedClipKeying();
    expect(status, told).not.toBe('FAIL');
    if (status !== 'PASS') expect.fail(`INCONCLUSIVE: ${told}; this is not a pass`);
  }, TIMEOUT);

  it(`${AC6} planted clip-key-slow, which waits 0.5 s after keying each frame, reads FAIL against the ${LIMIT_S} s budget`, async () => {
    const { status, told } = await judgedClipKeying('clip-key-slow');
    expect(status, told).not.toBe('PASS');
    if (status !== 'FAIL') expect.fail(`INCONCLUSIVE: ${told}; this is not a pass`);
  }, TIMEOUT);
});
