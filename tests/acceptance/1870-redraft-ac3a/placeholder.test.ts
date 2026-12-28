import { spawnSync } from 'node:child_process';
import { constants, copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { inflateSync } from 'node:zlib';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';

type Json = null | boolean | number | string | Json[] | { [key: string]: Json };
type JsonObject = { [key: string]: Json };
interface Image { width: number; height: number; rgba: Uint8Array }

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const DOC = '01JB1870A30000000000000001';
const LAYER = 'boxes';
const WINDOW: [number, number] = [640, 480];
const PANEL: [number, number, number, number] = [80, 60, 480, 360];
const CODE = 'out_of_range';

const isObject = (v: Json | undefined): v is JsonObject => typeof v === 'object' && v !== null && !Array.isArray(v);
const shown = (v: Json | undefined, at = 1500): string => JSON.stringify(v)?.slice(0, at) ?? 'undefined';

function inconclusive(reason: string): never {
  expect.fail(`INCONCLUSIVE: ${reason}; this is not a pass`);
}

const CARGO_ARGS = ['build', '--locked', '--bin', 'deep-show'];
function buildDeepShow(into: string): string {
  const env = { ...process.env, CARGO_INCREMENTAL: process.env['CARGO_INCREMENTAL'] ?? '0', CARGO_PROFILE_DEV_DEBUG: process.env['CARGO_PROFILE_DEV_DEBUG'] ?? '0' };
  const run = spawnSync('cargo', CARGO_ARGS, { cwd: REPO, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, env });
  if (run.error) return `cargo could not run: ${run.error.message}`;
  if (run.status !== 0) return `cargo ${CARGO_ARGS.join(' ')} failed:\n${run.stderr.split('\n').filter((l) => !/Blocking waiting|Compiling|Finished/.test(l)).join('\n').slice(0, 4000)}`;
  copyFileSync(join(process.env['CARGO_TARGET_DIR'] ?? join(REPO, 'target'), 'debug', 'deep-show'), into, constants.COPYFILE_FICLONE);
  return '';
}

let binDir = '';
let buildError = 'not built';
beforeAll(() => {
  binDir = mkdtempSync(join(tmpdir(), 'deep-1870-ac3a-bin-'));
  buildError = buildDeepShow(join(binDir, 'deep-show'));
}, 3_600_000);
afterAll(() => { if (binDir) rmSync(binDir, { recursive: true, force: true }); });
function deepShow(): string {
  expect(buildError, `deep-show builds: cargo ${CARGO_ARGS.join(' ')}`).toBe('');
  return join(binDir, 'deep-show');
}

let dir = '';
beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'deep-1870-ac3a-')); });
afterEach(() => { if (dir) rmSync(dir, { recursive: true, force: true }); dir = ''; });

function oneBigBoxWithNoLight(): JsonObject {
  return {
    format: 1, profile: 'scene', title: 'One big box', description: 'One box whose size is a word, in a scene with no light.',
    size: [PANEL[2], PANEL[3]], camera: 'cam', transport: { span: '4s' }, requires: { modules: { scene3d: '^1' } },
    items: {
      cam: { id: 'cam', name: 'cam', order: 'a000', kind: 'camera@1', params: { projection: 'perspective', position: [0, 0, 8], target: [0, 0, 0], fov: 40 } },
      box: { id: 'box', name: 'box', order: 'a001', kind: 'mark.box@1', params: { size: 'big', paint: { fill: { role: 'accent' } } } },
    },
  };
}

function storedInAgentLayer(document: JsonObject): JsonObject {
  const items = Object.fromEntries(Object.entries(document['items'] as JsonObject).map(([id, item]) => [id, { ...(item as JsonObject), layer: LAYER }]));
  return { ...document, id: DOC.toLowerCase(), layers: { [LAYER]: { writer: 'agent:thread-alpha', title: 'Boxes', order: 'a0' } }, items };
}

function windowLine(evidence: string, out: string, document: JsonObject): JsonObject {
  return {
    evidence, out, window: WINDOW,
    sessions: { 'sess-alpha': { thread: 'thread-alpha', name: 'Test agent alpha', process: { pid: 4100, start: 1_000 } } },
    panels: { p1: { rect: PANEL } },
    docs: { [DOC]: { panel: 'p1', document } },
    calls: [],
  };
}

function drawWindow(bin: string, line: JsonObject): JsonObject {
  const run = spawnSync(bin, ['screen'], { cwd: REPO, input: `${JSON.stringify(line)}\n`, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, timeout: 600_000, killSignal: 'SIGKILL' });
  if (run.error) throw Error(`deep-show screen: ${run.error.message}`);
  expect(run.status, `deep-show screen exits 0 (${run.signal ?? 'no signal'}); stderr: ${(run.stderr ?? '').slice(-2000)}`).toBe(0);
  const first = (run.stdout ?? '').split('\n').find((l) => l !== '') ?? 'null';
  const answer = JSON.parse(first) as Json;
  expect(isObject(answer), `deep-show screen answers an object: ${first.slice(0, 800)}`).toBe(true);
  return answer as JsonObject;
}

function paeth(a: number, b: number, c: number): number {
  const p = a + b - c; const pa = Math.abs(p - a); const pb = Math.abs(p - b); const pc = Math.abs(p - c);
  return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
}
function decodePng(file: Buffer): Image {
  let at = 8; let width = 0; let height = 0; let depth = 0; let color = 0; let interlace = 0;
  const data: Buffer[] = [];
  while (at < file.length) {
    const length = file.readUInt32BE(at); const type = file.toString('latin1', at + 4, at + 8); const body = file.subarray(at + 8, at + 8 + length);
    if (type === 'IHDR') { width = body.readUInt32BE(0); height = body.readUInt32BE(4); depth = body[8]!; color = body[9]!; interlace = body[12]!; }
    else if (type === 'IDAT') data.push(body);
    else if (type === 'IEND') break;
    at += 12 + length;
  }
  if (depth !== 8 || (color !== 2 && color !== 6) || interlace !== 0) throw Error(`PNG is depth ${depth}, color type ${color}, interlace ${interlace}; the reader takes 8-bit RGB/RGBA, no interlace`);
  const channels = color === 6 ? 4 : 3; const stride = width * channels;
  const raw = inflateSync(Buffer.concat(data));
  const rgba = new Uint8Array(width * height * 4);
  let previous = new Uint8Array(stride);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)]!;
    const line = new Uint8Array(raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1)));
    for (let i = 0; i < stride; i++) {
      const a = i >= channels ? line[i - channels]! : 0; const b = previous[i]!; const c = i >= channels ? previous[i - channels]! : 0; const x = line[i]!;
      const v = filter === 0 ? x : filter === 1 ? x + a : filter === 2 ? x + b : filter === 3 ? x + ((a + b) >> 1) : filter === 4 ? x + paeth(a, b, c) : NaN;
      if (Number.isNaN(v)) throw Error(`PNG filter ${filter}`);
      line[i] = v & 255;
    }
    for (let x = 0; x < width; x++) {
      const o = (y * width + x) * 4;
      rgba[o] = line[x * channels]!; rgba[o + 1] = line[x * channels + 1]!; rgba[o + 2] = line[x * channels + 2]!; rgba[o + 3] = channels === 4 ? line[x * channels + 3]! : 255;
    }
    previous = line;
  }
  return { width, height, rgba };
}

const pixelAt = (image: Image, x: number, y: number): number[] => Array.from(image.rgba.subarray((y * image.width + x) * 4, (y * image.width + x) * 4 + 3));
const hex = (rgb: number[]): string => `#${rgb.map((c) => c.toString(16).padStart(2, '0')).join('')}`;

function panelMiddleOffGround(image: Image, ground: number[]): { off: number; of: number } {
  const [x0, y0, w, h] = PANEL.map((v) => Math.round(v * image.width / WINDOW[0])) as [number, number, number, number];
  let off = 0; let of = 0;
  for (let y = y0 + Math.round(h / 4); y < y0 + Math.round((3 * h) / 4); y++) {
    for (let x = x0 + Math.round(w / 4); x < x0 + Math.round((3 * w) / 4); x++) {
      of++;
      if (pixelAt(image, x, y).some((c, k) => Math.abs(c - ground[k]!) > 8)) off++;
    }
  }
  return { off, of };
}

function placesNamingCodeForLayer(value: Json, path: string, forLayer: boolean): string[] {
  if (Array.isArray(value)) return value.flatMap((v, i) => placesNamingCodeForLayer(v, `${path}[${i}]`, forLayer));
  if (!isObject(value)) return value === CODE && forLayer ? [path] : [];
  const named = forLayer || Object.values(value).includes(LAYER);
  return Object.entries(value).flatMap(([k, v]) => placesNamingCodeForLayer(v, `${path}.${k}`, named || k === LAYER));
}

describe('#1870 AC3 the app canvas panel shows the refused 3D document', () => {
  it('a one-box 3D document with no light whose box size is "big" draws the placeholder in its panel, and the window reply names out_of_range for its layer', () => {
    if (process.platform !== 'darwin') inconclusive(`deep-show screen draws the window on macOS only; this is ${process.platform}`);
    const out = join(dir, 'window.png');
    const evidence = join(dir, 'evidence');
    mkdirSync(evidence);
    const answer = drawWindow(deepShow(), windowLine(evidence, out, storedInAgentLayer(oneBigBoxWithNoLight())));
    if (answer['ok'] !== true && answer['code'] === 'unsupported_platform') inconclusive(`deep-show screen found no GPU here: ${shown(answer)}`);
    expect(answer['ok'], `deep-show screen draws the window: ${shown(answer)}`).toBe(true);
    expect(existsSync(out), 'deep-show screen writes the window as a PNG').toBe(true);
    const image = decodePng(readFileSync(out));
    const ground = pixelAt(image, 2, 2);
    const { off, of } = panelMiddleOffGround(image, ground);
    const windowReply = Object.fromEntries(Object.entries(answer).filter(([k]) => k !== 'replies'));
    const places = placesNamingCodeForLayer(windowReply, 'reply', false);
    const rows = Array.isArray(answer['items']) ? answer['items'].filter((r) => isObject(r) && r['layer'] === LAYER).length : 0;
    console.log(`PROOF #1870 AC3 window: ${JSON.stringify({ ground: hex(ground), panel_middle_off_ground: `${off} of ${of} px`, out_of_range_for_layer_at: places, reply: windowReply })}`);
    const failures: string[] = [];
    if (off < 100) failures.push(`the panel's middle is the bare window ground ${hex(ground)}: ${off} of ${of} px differ from it, so no placeholder is drawn for layer ${LAYER} (items lists ${rows} rows of the layer)`);
    if (places.length === 0) failures.push(`the window's reply names no ${CODE} for layer ${LAYER}: ${shown(windowReply)}`);
    expect(failures, `the refused document's panel:\n  ${failures.join('\n  ')}`).toEqual([]);
  }, 900_000);
});
