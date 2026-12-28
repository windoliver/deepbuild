import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { inflateSync } from 'node:zlib';
import { afterEach, expect } from 'vitest';
import {
  DOC, FLICKS, REPO, TIMEOUT, bgra, blake3, blocked, decodePng, failsNaming, isObject, none, present, scenario, sha256, show, useShow,
  type JsonObject, type JsonValue,
} from '../501/helpers.ts';

export { failsNaming, none, useShow };

export const AC = { 1: 'AC1 #5511.1a1d448c', 2: 'AC2 #5511.e1188c3b', 3: 'AC3 #5511.9eb43c1f' } as const;
export const SET = 'full,test-export-guards,test-encode-tools';
export const TWIN = 'export_ignores_raised_errors';
const FAULT = 'test.validation_error@1';

type Route = 'direct' | 'exr' | 'hdr';
const ROUTE: Record<Route, string> = { direct: 'the direct video route', exr: 'the EXR route', hdr: 'the HDR video route' };
const DRAW: Record<Route, string> = { direct: 'texture', exr: 'layers', hdr: 'layers' };
const OUT: Record<Route, string> = { direct: 'frames', exr: 'layers', hdr: 'film.mp4' };

const FPS = 30;
const FRAME = FLICKS / FPS;
const SIZE: [number, number] = [1280, 720];
const FRAMES = [0, 1, 2];
const SURFACE_TOOL = 'test-frames@1.0.0';

export function useTemp(): () => string {
  const made: string[] = [];
  afterEach(() => { for (const d of made.splice(0)) rmSync(d, { recursive: true, force: true }); });
  return () => { const d = mkdtempSync(join(tmpdir(), 'deep-5511-')); made.push(d); return d; };
}

export function needsPlatform(route: Route): void {
  if (route === 'direct' && process.platform !== 'darwin') blocked(`${SURFACE_TOOL}, the one encode tool that takes the bare texture as a GPU surface, is macOS's, and this is ${process.platform}`);
  if (route === 'hdr' && process.platform !== 'darwin') blocked(`the hardware HEVC encoder the HDR video route writes through is macOS's, and this is ${process.platform}`);
}

function film(faulted: boolean): JsonObject {
  const box = (id: string, size: number[], pos: number[], role: string, order: string): JsonObject =>
    ({ id, kind: 'mark.box@1', name: `Box ${id}`, order, params: { size, paint: { fill: { role } } }, at: { pos } });
  const items: JsonObject = {
    cam: { id: 'cam', kind: 'camera@1', name: 'Camera', order: 'a0', params: { projection: 'perspective', position: [-1.5, 1, 8], target: [0, 0, 0], fov: 40 } },
    floor: box('floor', [8, 0.1, 8], [0, -1.05, 0], 'muted', 'a1'),
    box: box('box', [2, 2, 2], [0, 0, 0], 'accent', 'a2'),
  };
  if (faulted) items['fault'] = { id: 'fault', kind: FAULT, name: 'Fault', order: 'a3', params: { frame: 1 } };
  return {
    format: 1, profile: 'scene', title: faulted ? 'Three frames, a fault on the middle one' : 'Three frames',
    description: 'A #5511 acceptance fixture: a box on a floor, the camera moving across it over three frames.',
    size: SIZE, camera: 'cam', transport: { span: FRAMES.length * FRAME, frame_rate: [FPS, 1] },
    requires: { modules: faulted ? { scene3d: '^1', 'test.guards': '^1' } : { scene3d: '^1' } },
    items,
    channels: {
      cam_x: { target: 'items/cam/params/position/0', type: 'f32', keys: { k00000: { t: 0, value: -1.5, interp: 'linear' }, k00001: { t: 2 * FRAME, value: 1.5, interp: 'linear' } } },
    },
  };
}
const CLEAN = film(false);
const FAULTED = film(true);

function exportCall(route: Route, out: string): JsonObject {
  const range = [0, FRAMES.length * FRAME];
  if (route === 'direct') return { call: 'export', doc: DOC.a, out, frame_rate: [FPS, 1], range, video: { codec: 'png_seq' }, tool: SURFACE_TOOL, brief: { tools: [SURFACE_TOOL] }, purpose: 'draft' };
  if (route === 'exr') return { call: 'export', doc: DOC.a, out, frame_rate: [FPS, 1], range, video: { codec: 'exr' } };
  return { call: 'export', doc: DOC.a, out, frame_rate: [FPS, 1], range, video: { codec: 'hevc', color: 'bt2020_pq', bit_depth: 10 } };
}
const decodeCall = (out: string, dir: string): JsonObject => ({ call: 'media_decode', path: out, out: dir, format: 'rgba32f', frames: FRAMES });

interface Ran { replies: JsonObject[]; stderr: string }
function runShow(bin: string, sc: JsonObject, cache: string, what: string): Ran {
  const r = spawnSync(bin, ['run', '--cache', cache], { cwd: REPO, input: `${JSON.stringify(sc)}\n`, encoding: 'utf8', maxBuffer: 1 << 30, timeout: TIMEOUT, killSignal: 'SIGKILL' });
  if (r.error) expect.fail(`${what}: deep-show run didn't finish: ${r.error.message}`);
  const lines = (r.stdout ?? '').split('\n').filter((l) => l !== '');
  expect(r.status, `${what}: deep-show run exits 0 (signal ${r.signal ?? 'none'}); stdout: ${(r.stdout ?? '').slice(0, 800)}; stderr: ${(r.stderr ?? '').slice(-1500)}`).toBe(0);
  expect(lines.length, `${what}: deep-show run answers one line: ${(r.stdout ?? '').slice(0, 800)}`).toBe(1);
  const answer = JSON.parse(lines[0]!) as JsonValue;
  expect(isObject(answer) && answer['ok'] === true, `${what}: deep-show run answers the scenario ok: ${show(answer)}`).toBe(true);
  const replies = (answer as JsonObject)['replies'];
  expect(Array.isArray(replies) && replies.length === (sc['calls'] as JsonValue[]).length, `${what}: one reply per call: ${show(answer)}`).toBe(true);
  return { replies: (replies as JsonValue[]).map((v) => (isObject(v) ? v : {})), stderr: r.stderr ?? '' };
}

function blockedBy(reply: JsonObject, what: string): void {
  const code = String(reply['code'] ?? '');
  const missing = reply['outcome'] === 'blocked' || /adapter|gpu_unavailable|no_gpu|encoder_unavailable|tool_unavailable/.test(code)
    || (code === 'export.color_unsupported' && reply['field'] === 'tool');
  if (missing) blocked(`${what}: the adapter or the encoder the route needs is missing here: ${show(reply, 800)}`);
}

interface DeviceError { kind: string; text: string }
function deviceErrors(stderr: string): DeviceError[] {
  const parts = stderr.split(/^deep-gpu: the device raised an? (\w+) error: /m);
  const out: DeviceError[] = [];
  for (let i = 1; i + 1 < parts.length; i += 2) out.push({ kind: parts[i]!, text: parts[i + 1]!.split(/^deep-gpu: /m)[0]! });
  return out;
}
const faultsNamed = (e: DeviceError): { frame: number; draw: string }[] =>
  [...e.text.matchAll(/test\.validation_error@1 frame (\d+) (\w+)/g)].map((m) => ({ frame: Number(m[1]), draw: m[2]! }));

function noDeviceErrors(stderr: string, what: string): string[] {
  const errors = deviceErrors(stderr);
  return errors.length ? [`${what}: the device raised ${errors.length} error(s) on a clean export: ${errors.map((e) => `${e.kind}: ${e.text.trim().slice(0, 300)}`).join(' | ')}`] : [];
}

function faultRaised(route: Route, stderr: string, what: string): string[] {
  const errors = deviceErrors(stderr);
  const named = errors.flatMap((e) => faultsNamed(e).map((f) => ({ ...f, kind: e.kind })));
  if (named.length === 0) return [`unproven: ${what}: stderr holds no device error naming \`${FAULT} frame 1\`, so the device wasn't seen to raise the planted error during frame 1; stderr: ${stderr.slice(-800)}`];
  const failures: string[] = [];
  for (const f of named) {
    if (f.frame !== 1) failures.push(`${what}: the device raised the planted error on frame ${f.frame}, not only on the middle frame 1`);
    if (f.kind !== 'validation') failures.push(`${what}: the device raised the planted error on frame ${f.frame} as a ${f.kind} error, not validation`);
    if (f.draw !== DRAW[route]) failures.push(`unproven: ${what}: frame ${f.frame} was drawn by the ${f.draw} draw, not ${ROUTE[route]}'s ${DRAW[route]} draw, so the route under test didn't run`);
  }
  const others = errors.filter((e) => faultsNamed(e).length === 0);
  if (others.length) failures.push(`${what}: the device raised error(s) besides the planted one: ${others.map((e) => `${e.kind}: ${e.text.trim().slice(0, 300)}`).join(' | ')}`);
  return failures;
}

function reportsValidationAtFrame1(reply: JsonObject): boolean {
  const at = (o: JsonValue | undefined): boolean => isObject(o) && o['code'] === 'validation' && o['frame'] === 1;
  return reply['outcome'] !== 'exported' && (at(reply) || (Array.isArray(reply['issues']) && reply['issues'].some(at)));
}

type Row = { frame: number; blake3: string };
function handedOf(reply: JsonObject, what: string): Row[] | string {
  const rows = reply['handed'];
  if (!Array.isArray(rows)) return `${what}: the reply holds no \`handed\` record of the frames handed to the writer or encoder: ${show(reply, 600)}`;
  const bad = rows.find((r) => !isObject(r) || !Number.isInteger(r['frame']) || typeof r['blake3'] !== 'string' || !/^[0-9a-f]{64}$/.test(r['blake3']));
  if (bad !== undefined) return `${what}: a \`handed\` row isn't {frame, blake3}: ${show(bad)}`;
  return rows.map((r) => ({ frame: (r as JsonObject)['frame'] as number, blake3: (r as JsonObject)['blake3'] as string }));
}

function filesIn(dir: string): string[] {
  if (!existsSync(dir)) return [];
  const out: string[] = [];
  const walk = (d: string): void => { for (const e of readdirSync(d).sort()) { const p = join(d, e); if (statSync(p).isDirectory()) walk(p); else out.push(relative(dir, p)); } };
  walk(dir);
  return out;
}

interface Exr { width: number; height: number; channels: { name: string; type: number }[]; planes: Map<string, Buffer> }
function readExr(file: Buffer): Exr {
  if (file.readUInt32LE(0) !== 20000630) throw Error('not an OpenEXR file');
  let p = 8;
  const cstr = (): string => { const end = file.indexOf(0, p); const s = file.toString('latin1', p, end); p = end + 1; return s; };
  const channels: { name: string; type: number }[] = [];
  let compression = -1; let box = [0, 0, -1, -1];
  for (;;) {
    const name = cstr();
    if (name === '') break;
    cstr();
    const size = file.readInt32LE(p); p += 4;
    const body = file.subarray(p, p + size); p += size;
    if (name === 'compression') compression = body[0]!;
    if (name === 'dataWindow') box = [0, 4, 8, 12].map((o) => body.readInt32LE(o));
    if (name === 'channels') {
      let q = 0;
      while (body[q] !== 0) { const end = body.indexOf(0, q); const n = body.toString('latin1', q, end); channels.push({ name: n, type: body.readInt32LE(end + 1) }); q = end + 17; }
    }
  }
  const [x0, y0, x1, y1] = box as [number, number, number, number];
  const width = x1 - x0 + 1; const height = y1 - y0 + 1;
  const lines = compression === 3 ? 16 : 1;
  if (![0, 2, 3].includes(compression)) throw Error(`compression ${compression} isn't read here`);
  const bytesOf = (t: number): number => (t === 1 ? 2 : 4);
  const lineBytes = channels.reduce((s, c) => s + width * bytesOf(c.type), 0);
  const blocks = Math.ceil(height / lines);
  const planes = new Map(channels.map((c) => [c.name, Buffer.alloc(width * height * bytesOf(c.type))]));
  for (let b = 0; b < blocks; b++) {
    const at = Number(file.readBigUInt64LE(p + 8 * b));
    const y = file.readInt32LE(at) - y0; const size = file.readInt32LE(at + 4);
    const n = Math.min(lines, height - y);
    let raw = file.subarray(at + 8, at + 8 + size);
    if (size < n * lineBytes) {
      const t = inflateSync(raw);
      for (let i = 1; i < t.length; i++) t[i] = (t[i - 1]! + t[i]! - 128) & 255;
      const half = Math.ceil(t.length / 2); const u = Buffer.alloc(t.length);
      for (let i = 0; i < t.length; i++) u[i] = i % 2 === 0 ? t[i / 2]! : t[half + (i - 1) / 2]!;
      raw = u;
    }
    let q = 0;
    for (let l = 0; l < n; l++) for (const c of channels) { const w = width * bytesOf(c.type); raw.copy(planes.get(c.name)!, (y + l) * w, q, q + w); q += w; }
  }
  return { width, height, channels, planes };
}

const LAYERS: [string, number][] = [['color.A', 1], ['color.B', 1], ['color.G', 1], ['color.R', 1], ['depth.Z', 2], ['id.ID', 0], ['normal.X', 1], ['normal.Y', 1], ['normal.Z', 1]];

interface Seen { frames: number[]; pixels: string[]; boundary: string[]; handed: Row[] }
export interface Clean { failures: string[]; seen: Seen; summary: string }

interface Decoded { reply: JsonObject; dir: string }
function cleanSeen(route: Route, reply: JsonObject, out: string, decoded: Decoded | undefined, what: string): Clean {
  const failures: string[] = [];
  const empty: Seen = { frames: [], pixels: [], boundary: [], handed: [] };
  blockedBy(reply, what);
  if (reply['outcome'] !== 'exported') return { failures: [`${what}: the export isn't made: ${show(reply, 1200)}`], seen: empty, summary: `not exported: ${show(reply, 300)}` };
  const receipt = isObject(reply['receipt']) ? reply['receipt'] : {};
  let seen: Seen = empty;
  let routeSeen = '';
  if (route === 'direct') {
    const work = isObject(reply['work']) ? reply['work'] : {};
    routeSeen = `handoff ${String(receipt['handoff'])}, ${String(work['draws'])} draws, ${String(work['frames_read_back'])} frames read back`;
    if (receipt['handoff'] !== 'surface' || work['draws'] !== 3 || work['frames_read_back'] !== 0) failures.push(`unproven: ${what}: the frames didn't go the bare texture route (receipt handoff surface, work 3 draws and no frame read back): ${routeSeen}`);
    const boundary = Array.isArray(receipt['frame_hashes']) ? receipt['frame_hashes'].map(String) : [];
    const report = isObject(receipt['encoder']) && isObject(receipt['encoder']['report']) && Array.isArray(receipt['encoder']['report']['frames']) ? receipt['encoder']['report']['frames'].map(String) : [];
    if (show(report) !== show(boundary)) failures.push(`${what}: the encode tool's own hashes of the slots it was handed ${show(report)} aren't the receipt's frame hashes ${show(boundary)}`);
    const names = existsSync(out) ? readdirSync(out).sort() : [];
    if (show(names) !== show(FRAMES.map((k) => `${String(k).padStart(6, '0')}.png`))) failures.push(`${what}: the output folder holds ${show(names)}, not 000000.png to 000002.png`);
    const pixels = names.filter((n) => n.endsWith('.png')).map((n) => blake3(bgra(decodePng(readFileSync(join(out, n))))));
    if (show(pixels) !== show(boundary)) failures.push(`${what}: the written frames' BGRA hashes ${show(pixels)} aren't the frames handed to the encoder ${show(boundary)}`);
    seen = { frames: names.map((n) => Number.parseInt(n, 10)), pixels, boundary, handed: [] };
  } else if (route === 'exr') {
    routeSeen = `target ${String(receipt['target'])}, ${String(receipt['frames'])} frames`;
    if (receipt['target'] !== 'exr' || receipt['frames'] !== 3 || receipt['first'] !== 0) failures.push(`${what}: the receipt isn't three EXR frames from frame 0: ${show(receipt, 600)}`);
    const names = existsSync(out) ? readdirSync(out).sort() : [];
    if (show(names) !== show(FRAMES.map((k) => `${String(k).padStart(6, '0')}.exr`))) failures.push(`${what}: the output folder holds ${show(names)}, not 000000.exr to 000002.exr`);
    const files = isObject(receipt['files']) ? receipt['files'] : {};
    const bytes = names.map((n) => readFileSync(join(out, n)));
    const boundary = bytes.map((b) => sha256(b));
    names.forEach((n, i) => { if (files[n] !== boundary[i]) failures.push(`${what}: ${n} on disk has SHA-256 ${boundary[i]}, the receipt says ${show(files[n])}`); });
    const pixels = bytes.map((b, i) => {
      const exr = readExr(b);
      const kinds = exr.channels.map((c) => [c.name, c.type]);
      if (show(kinds) !== show(LAYERS)) failures.push(`${what}: ${names[i]} holds the channels ${show(kinds)}, not the 3D layer draw's color, depth, id and normal`);
      if (exr.width !== SIZE[0] || exr.height !== SIZE[1]) failures.push(`${what}: ${names[i]} is ${exr.width} × ${exr.height}, not ${SIZE[0]} × ${SIZE[1]}`);
      return sha256(Buffer.concat(['color.R', 'color.G', 'color.B', 'color.A'].map((c) => exr.planes.get(c) ?? Buffer.alloc(0))));
    });
    seen = { frames: names.map((n) => Number.parseInt(n, 10)), pixels, boundary: bytes.map((b) => blake3(b)), handed: [] };
  } else {
    routeSeen = `color ${String(receipt['color'])}, ${String(receipt['bit_depth'])} bits, handoff ${String(receipt['handoff'])}`;
    if (receipt['color'] !== 'bt2020_pq' || receipt['bit_depth'] !== 10 || receipt['frames'] !== 3) failures.push(`${what}: the receipt isn't three BT.2020 PQ 10-bit frames: ${show(receipt, 600)}`);
    const boundary = Array.isArray(receipt['frame_hashes']) ? receipt['frame_hashes'].map(String) : [];
    if (!existsSync(out)) failures.push(`${what}: the export wrote no ${out}`);
    const answer = decoded?.reply['decoded'];
    const streams = isObject(answer) && Array.isArray(answer['streams']) ? answer['streams'] : [];
    const video = streams.find((s) => isObject(s) && s['type'] === 'video') as JsonObject | undefined;
    const frames = video && Array.isArray(video['frames']) ? video['frames'] : [];
    const pixels = frames.map((f) => (decoded && isObject(f) && typeof f['file'] === 'string' ? sha256(readFileSync(join(decoded.dir, f['file']))) : ''));
    if (pixels.length !== 3 || pixels.includes('')) failures.push(`${what}: the written film doesn't decode to three frames: ${show(decoded?.reply ?? null, 600)}`);
    seen = { frames: pixels.map((_, k) => k), pixels, boundary, handed: [] };
  }
  if (show(seen.frames) !== show(FRAMES)) failures.push(`${what}: the output holds frames ${show(seen.frames)}, not ${show(FRAMES)}`);
  if (new Set(seen.pixels).size !== 3) failures.push(`${what}: the three frames aren't three distinguishable pictures: ${show(seen.pixels)}`);
  if (new Set(seen.boundary).size !== 3) failures.push(`${what}: the three frames at the boundary aren't three distinct pictures: ${show(seen.boundary)}`);
  const handed = handedOf(reply, what);
  if (typeof handed === 'string') failures.push(handed);
  else {
    seen = { ...seen, handed };
    if (show(handed.map((r) => r.frame)) !== show(FRAMES)) failures.push(`${what}: \`handed\` lists frames ${show(handed.map((r) => r.frame))}, not ${show(FRAMES)}`);
    if (show(handed.map((r) => r.blake3)) !== show(seen.boundary)) failures.push(`${what}: \`handed\` hashes ${show(handed.map((r) => r.blake3))} aren't what reached ${route === 'exr' ? 'the EXR writer\'s files' : 'the encoder'}: ${show(seen.boundary)}`);
  }
  return { failures, seen, summary: `route: ${routeSeen}; output: frames ${show(seen.frames)}, pixel hashes ${seen.pixels.map((h) => h.slice(0, 12)).join(' ')}` };
}

function paths(dir: string, route: Route): { evidence: string; cache: string; folder: string; out: string; decoded: string } {
  const p = { evidence: join(dir, 'evidence'), cache: join(dir, 'cache'), folder: join(dir, 'out'), out: join(dir, 'out', OUT[route]), decoded: join(dir, 'decoded') };
  mkdirSync(p.cache, { recursive: true });
  mkdirSync(p.folder, { recursive: true });
  return p;
}
const decodedAt = (route: Route, ran: Ran, at: number, dir: string): Decoded | undefined => (route === 'hdr' ? { reply: ran.replies[at]!, dir } : undefined);
const deviceSeen = (stderr: string): string => {
  const errors = deviceErrors(stderr);
  return errors.length ? errors.map((e) => `${e.kind} (${faultsNamed(e).map((f) => `frame ${f.frame} ${f.draw}`).join(', ') || 'unlabelled'})`).join(', ') : 'no error raised';
};

function magentaKept(cache: string): string[] {
  return filesIn(cache).filter((f) => f.endsWith('.rgba')).filter((f) => {
    const b = readFileSync(join(cache, f));
    let m = 0;
    for (let i = 0; i + 3 < b.length; i += 4) if (b[i] === 255 && b[i + 1] === 0 && b[i + 2] === 255 && b[i + 3] === 255) m++;
    return m * 8 > b.length;
  });
}

export function cleanControl(route: Route, bin: string, dir: string): Clean {
  const p = paths(dir, route);
  const what = `${ROUTE[route]}'s clean control`;
  const calls = [present(DOC.a, CLEAN), exportCall(route, p.out), ...(route === 'hdr' ? [decodeCall(p.out, p.decoded)] : [])];
  const ran = runShow(bin, scenario(p.evidence, calls), p.cache, what);
  expect(ran.replies[0]!['outcome'], `${what}: the clean film is presented: ${show(ran.replies[0])}`).toBe('presented');
  const c = cleanSeen(route, ran.replies[1]!, p.out, decodedAt(route, ran, 2, p.decoded), what);
  const summary = `${what}: ${c.summary}; device: ${deviceSeen(ran.stderr)}`;
  console.log(`[5511] ${summary}`);
  return { failures: [...c.failures, ...noDeviceErrors(ran.stderr, what)], seen: c.seen, summary };
}

export function faulted(route: Route, bin: string, dir: string, planted?: string): string[] {
  const p = paths(dir, route);
  const what = `${ROUTE[route]}'s export with a validation error raised on its middle draw${planted ? ` (planted ${planted})` : ''}`;
  const calls = [present(DOC.a, FAULTED), exportCall(route, p.out), { call: 'receipt', out: p.out }];
  const ran = runShow(bin, scenario(p.evidence, calls, planted ? { planted } : {}), p.cache, what);
  const [shown, reply, receipt] = ran.replies as [JsonObject, JsonObject, JsonObject];
  blockedBy(reply, what);
  const failures: string[] = [];
  if (shown['outcome'] !== 'presented') failures.push(`${what}: the faulted film isn't presented: ${show(shown, 800)}`);
  if (!reportsValidationAtFrame1(reply)) failures.push(`${what}: the export answers ${show(reply, 800)}, not validation for frame 1`);
  failures.push(...faultRaised(route, ran.stderr, what));
  const handed = handedOf(reply, what);
  if (typeof handed === 'string') failures.push(handed);
  else if (handed.some((r) => r.frame >= 1)) failures.push(`${what}: frame 1's picture or a later one reached the ${route === 'exr' ? 'writer' : 'encoder'}: \`handed\` lists frames ${show(handed.map((r) => r.frame))}`);
  const left = filesIn(p.folder);
  if (left.length) failures.push(`${what}: the failed export left a result after frame 1 failed: ${show(left)}`);
  if (receipt['receipt'] !== undefined) failures.push(`${what}: the run answers a receipt for the export that failed on frame 1: ${show(receipt, 600)}`);
  const kept = magentaKept(p.cache);
  if (kept.length) failures.push(`${what}: the cache keeps frame 1's faulted picture: ${show(kept)}`);
  console.log(`[5511] ${what}: route: ${ROUTE[route]}; device: ${deviceSeen(ran.stderr)}; output: ${String(reply['outcome'])} ${show(reply['code'] ?? null)}, handed ${typeof handed === 'string' ? 'none' : show(handed.map((r) => r.frame))}, left ${show(left)}`);
  return failures;
}

export function afterFault(route: Route, bin: string, dir: string, control: Seen): string[] {
  const p = paths(dir, route);
  const what = `${ROUTE[route]}'s clean export after a validation error on the same device`;
  const calls = [present(DOC.a, FAULTED), exportCall(route, p.out), present(DOC.a, CLEAN), exportCall(route, p.out), ...(route === 'hdr' ? [decodeCall(p.out, p.decoded)] : [])];
  const ran = runShow(bin, scenario(p.evidence, calls), p.cache, what);
  const [shownF, replyF, shownC, replyC] = ran.replies as [JsonObject, JsonObject, JsonObject, JsonObject];
  blockedBy(replyF, what);
  const failures: string[] = [];
  if (shownF['outcome'] !== 'presented') failures.push(`${what}: the faulted film isn't presented: ${show(shownF, 800)}`);
  if (!reportsValidationAtFrame1(replyF)) failures.push(`${what}: the faulted export before it answers ${show(replyF, 800)}, not validation for frame 1`);
  failures.push(...faultRaised(route, ran.stderr, what));
  if (shownC['outcome'] !== 'presented') failures.push(`${what}: the clean film isn't presented again: ${show(shownC, 800)}`);
  const c = cleanSeen(route, replyC, p.out, decodedAt(route, ran, 4, p.decoded), what);
  failures.push(...c.failures);
  const pairs: [keyof Seen, string][] = [['frames', 'frame indices'], ['pixels', 'per-frame pixel hashes'], ['boundary', 'frames at the boundary'], ['handed', '`handed` rows']];
  for (const [k, label] of pairs) if (show(c.seen[k]) !== show(control[k])) failures.push(`${what}: its ${label} ${show(c.seen[k])} aren't the clean control's ${show(control[k])}`);
  console.log(`[5511] ${what}: ${c.summary}; device: ${deviceSeen(ran.stderr)}`);
  return failures;
}
