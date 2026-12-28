import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect } from 'vitest';
import { presented, scenario } from '../501/helpers.ts';
import { buildShow, halves, python, readExr, type ExrPart, type JsonObject, type JsonValue } from '../1635/helpers.ts';
import { blur, DARK_SKY, look, ortho } from '../419/helpers.ts';

const HERE = dirname(fileURLToPath(import.meta.url));
export const FIXTURES = join(HERE, 'fixtures');

export const AC = {
  1: '#1783.430b3c2a',
  2: '#1783.c1f4f89d',
  3: '#1783.ecbe8fe6',
  4: '#1783.98bef0f0',
  5: '#1783.a5c29861',
  6: '#1783.f7cd5558',
  7: '#1783.3f5bd301',
  8: '#1783.c85347d2',
} as const;

export const SIZE: [number, number] = [64, 64];
export const PX_PER_M = 16;
const LOOK_ID = 'look-1783';
export const UNIT_SCALE_EV100 = -Math.log2(1.2);

const LICENSE: JsonObject = { id: 'CC0-1.0', terms: 'https://creativecommons.org/publicdomain/zero/1.0/legalcode', shareable: true, credit: 'Made by this suite' };

export interface LookAsk { exposure?: number; shutter?: boolean }

function matteLook(ask: LookAsk = {}): JsonObject {
  return {
    ...look({ export: 256, filter: 'box', filterPx: 1, vary: ask.shutter ? ['pixel', 'time'] : ['pixel'], motionBlur: ask.shutter ? blur('samples', 255) : 'none' }),
    id: LOOK_ID,
    exposure: ask.exposure ?? UNIT_SCALE_EV100,
  };
}

function store(evidence: string, value: JsonObject): string {
  const bytes = Buffer.from(JSON.stringify(value));
  const sha = createHash('sha256').update(bytes).digest('hex');
  mkdirSync(join(evidence, sha.slice(0, 2)), { recursive: true });
  writeFileSync(join(evidence, sha.slice(0, 2), sha.slice(2)), bytes);
  return sha;
}

export function scene(evidence: string, title: string, items: Record<string, JsonObject>, ask: LookAsk & { size?: [number, number]; target?: [number, number, number]; extra?: JsonObject } = {}): JsonObject {
  const size = ask.size ?? SIZE;
  const all: Record<string, JsonObject> = { cam: ortho(ask.target ?? [0, 0, 0], size[0] / PX_PER_M), sky: DARK_SKY, ...items };
  let order = 0;
  const named: JsonObject = {};
  for (const [id, item] of Object.entries(all)) named[id] = { id, name: id, order: `a${String(order++).padStart(3, '0')}`, ...item };
  return {
    format: 1, profile: 'scene', title, description: `${title}: a #1783 acceptance fixture.`, size, camera: 'cam', transport: { span: '2s' },
    requires: { modules: { scene3d: '^1' } }, look: { asset: `${LOOK_ID}@1` },
    assets: { [LOOK_ID]: { sha256: store(evidence, matteLook(ask)), license: LICENSE } },
    ...ask.extra, items: named,
  };
}


export function runShow(dir: string, calls: JsonObject[], planted?: string): JsonObject[] {
  const tag = `deep-show run${planted ? ` --planted ${planted}` : ''}`;
  const run = spawnSync(buildShow(), ['run', ...(planted ? ['--planted', planted] : [])], {
    cwd: dir, input: `${JSON.stringify(scenario(join(dir, 'evidence'), calls))}\n`, encoding: 'utf8', maxBuffer: 512 * 1024 * 1024, timeout: 3_600_000, killSignal: 'SIGKILL',
  });
  expect(run.status, `${tag} exits 0: ${(run.stderr ?? '').slice(-1500)}`).toBe(0);
  const answer = JSON.parse(run.stdout.split('\n')[0]!) as JsonObject;
  expect(answer['ok'], `${tag} took the scenario: ${JSON.stringify(answer).slice(0, 1500)}`).toBe(true);
  const replies = answer['replies'] as JsonObject[];
  calls.forEach((c, i) => { if (c['call'] === 'deep show') presented(replies[i]!, `${tag}: document ${String(c['doc'])}`); });
  return replies;
}

export function exrExport(doc: string, out: string, ask: JsonObject = {}): JsonObject {
  return { call: 'export', doc, out, range: { still: { t: '0s' } }, size: SIZE, video: { codec: 'exr' }, ...ask };
}

export function exported(reply: JsonObject, what: string): JsonObject {
  if (reply['code'] === 'unsupported_platform') throw new Error(`INCONCLUSIVE: ${what} reports unsupported_platform`);
  expect(reply['outcome'], `${what} is exported: ${JSON.stringify(reply).slice(0, 1500)}`).toBe('exported');
  return reply;
}

export function onePart(path: string, scratch: string): ExrPart {
  const parts = readExr(path, scratch);
  expect(parts.length, `${path} holds one part`).toBe(1);
  return parts[0]!;
}

export interface Plane { width: number; height: number; values: Float32Array }

const inLayer = (name: string, layer: string): boolean => name === layer || name.startsWith(`${layer}.`);

export function layerOf(part: ExrPart, layer: string, size: [number, number] = SIZE): Plane {
  const found = [...part.channels].filter(([name]) => inLayer(name, layer));
  expect(found.length, `layer ${layer}: one channel in the file (channels ${[...part.channels.keys()].join(', ')})`).toBe(1);
  const [name, c] = found[0]!;
  expect(c.shape, `layer ${layer}: channel ${name} is the frame's size`).toEqual([size[1], size[0]]);
  const values = c.dtype === 'float16' ? halves(c.data) : c.dtype === 'float32'
    ? new Float32Array(c.data.buffer.slice(c.data.byteOffset, c.data.byteOffset + c.data.length))
    : Float32Array.from(new Uint32Array(c.data.buffer.slice(c.data.byteOffset, c.data.byteOffset + c.data.length)));
  return { width: size[0], height: size[1], values };
}

export const value = (p: Plane, x: number, y: number): number => p.values[y * p.width + x]!;

export function channelsUnder(part: ExrPart, layer: string): Map<string, Buffer> {
  const out = new Map<string, Buffer>();
  for (const [name, c] of part.channels) if (inLayer(name, layer)) out.set(name, c.data);
  expect(out.size, `layer ${layer}: present (channels ${[...part.channels.keys()].join(', ')})`).toBeGreaterThan(0);
  return out;
}

export function idAt(part: ExrPart, x: number, y: number, size: [number, number] = SIZE): number {
  const ids = [...part.channels].filter(([name]) => inLayer(name, 'id'));
  expect(ids.length, `layer id: one channel (channels ${[...part.channels.keys()].join(', ')})`).toBe(1);
  const c = ids[0]![1];
  const i = y * size[0] + x;
  return c.dtype === 'uint32' ? c.data.readUInt32LE(i * 4) : c.data.readFloatLE(i * 4);
}

export interface Header { dataWindow: number[][]; displayWindow: number[][]; strings: Record<string, string> }

export function readHeader(path: string): Header {
  const r = spawnSync(python(), ['-I', join(HERE, 'tool', 'exr_header.py'), path], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  if (r.status !== 0) throw new Error(`the pinned OpenEXR 3.4.4 reader refused ${path}'s header: ${r.stderr.slice(-2000)}`);
  const parts = (JSON.parse(r.stdout) as { parts: Header[] }).parts;
  expect(parts.length, `${path} holds one part`).toBe(1);
  return parts[0]!;
}

export function manifestOf(path: string): { ids: Record<string, JsonValue>; mattes: JsonValue } {
  const text = readHeader(path).strings['manifest'];
  expect(text, `${path}: the header carries a string attribute manifest`).toBeTypeOf('string');
  const manifest = JSON.parse(text!) as JsonObject;
  expect(manifest['ids'], `${path}: the manifest maps each ID-layer value: ${text!.slice(0, 800)}`).toBeTypeOf('object');
  return { ids: manifest['ids'] as Record<string, JsonValue>, mattes: manifest['mattes'] ?? null };
}
