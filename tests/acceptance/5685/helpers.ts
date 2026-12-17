import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect } from 'vitest';
import { type Image, type JsonObject, type JsonValue, REPO, blocked, decodePng, isObject, look3d, obj, objs, seedEvidence, sha256, shown } from '../464/helpers.ts';
import { type Fn3, cube } from '../3968/helpers.ts';

export const AC = {
  1: 'AC1 #5685.cb98104d',
  2: 'AC2 #5685.c1f3d30b',
  3: 'AC3 #5685.136db695',
  4: 'AC4 #5685.95a8f4cd',
} as const;

export const SIZE: [number, number] = [480, 360];
export const LAYER = 'main';
const CODE_VALUES = 2;
const DRAWN_ALIKE = 0.99;

const RIPPLE = 2 * Math.PI * 4;
const wave = (u: number, p: number, v: number, q: number): number => 0.01 * Math.sin(RIPPLE * u + p) * Math.sin(RIPPLE * v + q);
const PASTEL: Fn3 = (r, g, b) => [0.34 + 0.6 * r + wave(r, 0.3, g, 1.1), 0.3 + 0.55 * g + wave(g, 0.7, b, 1.9), 0.26 + 0.5 * b + wave(b, 1.3, r, 0.5)];
export const pastelLut = (): string => cube(33, PASTEL, 'pastel').text;
const lutWithNan = (): string => cube(33, (r, g, b) => (r === 0.5 && g === 0.5 && b === 0.5 ? [Number.NaN, g, b] : PASTEL(r, g, b)), 'nan entry').text;

export type Stage = 'color_transform' | 'exposure' | 'tone_map' | 'grade';
const UNIT_EXPOSURE = Math.log2(1 / 1.2);
const DROPPED: Record<Stage, JsonValue> = { color_transform: null, exposure: UNIT_EXPOSURE, tone_map: 'none', grade: null };
export function finishedLook(lut: string, dropped?: Stage): JsonObject {
  const look = look3d('finished-5685', {}, {
    palette: { paper: '#f2f0ea', ink: '#22252b', slate: '#8a9099', brick: '#7a1f1f', sand: '#e0c060', sky: '#7fa7c9' },
    roles: { ground: 'paper', ink: 'ink', muted: 'slate', accent: 'brick', slate: 'slate', sand: 'sand', sky: 'sky' },
    exposure: 0.6, tone_map: 'filmic', grade: { slope: [0.8, 1, 1.15], power: [1.1, 1, 0.9], saturation: 0.8 },
    color_transform: { kind: 'cube_3d', asset: lut }, samples: { live: 1, export: 1 },
    ...(dropped ? { [dropped]: DROPPED[dropped] } : {}),
  });
  return Object.fromEntries(Object.entries(look).filter(([, v]) => v !== null));
}

export const docId = (n: number): string => `01JB5685D${String(n).padStart(17, '0')}`;
const solid = (size: number[], pos: number[], role: string): JsonObject => ({ kind: 'mark.box@1', params: { size, paint: { fill: { role } } }, at: { pos } });
const ITEMS: Record<string, JsonObject> = {
  cam: { kind: 'camera@1', params: { projection: 'perspective', target: [0, 0.6, 0], orbit: { azimuth: 20, elevation: 12, distance: 7 }, fov: 40, near: 0.1 } },
  slab: solid([5, 0.1, 2], [0, -0.05, 0], 'slate'),
  lamp: solid([1, 1, 1], [0, 0.5, 0], 'sand'),
  block: solid([0.8, 0.8, 0.8], [-1.6, 0.4, 0.3], 'accent'),
  crate: solid([0.8, 0.8, 0.8], [1.6, 0.4, -0.3], 'sky'),
  sun: { kind: 'light.sun@1', params: { illuminance: Math.PI, shadow: false }, at: { rot: [-35, 25, 0] } },
};
const LICENSE: JsonObject = { id: 'CC0-1.0', terms: 'https://creativecommons.org/publicdomain/zero/1.0/legalcode', shareable: true, credit: 'Made by this suite' };
function sceneIn(look: string, inLayer: boolean): JsonObject {
  const items = Object.entries(ITEMS).map(([id, item], k): [string, JsonObject] => [id, { id, name: id, order: `a${k}`, ...(inLayer ? { layer: LAYER } : {}), ...item }]);
  return {
    format: 1, profile: 'scene', title: 'Boxes on a slab', description: 'Boxes on a slab under a sun, in a finished look.', size: [...SIZE], camera: 'cam',
    transport: { span: '4s' }, requires: { modules: { scene3d: '^1' } }, look: { asset: 'finished-5685@1' },
    assets: { 'finished-5685': { sha256: look, license: LICENSE } }, items: Object.fromEntries(items),
    ...(inLayer ? { layers: { [LAYER]: { writer: 'agent:alpha', title: 'Main', order: 'a0' } } } : {}),
  };
}
export const sentScene = (look: string): JsonObject => sceneIn(look, false);
export const storedScene = (look: string, doc: string): JsonObject => ({ ...sceneIn(look, true), id: doc.toLowerCase() });
export const keptJson = (evidence: string, value: JsonObject): string => seedEvidence(evidence, Buffer.from(JSON.stringify(value)));
export const keptText = (evidence: string, text: string): string => seedEvidence(evidence, Buffer.from(text));

const SESSION = 'sess-5685';
export function runHub(bin: string, evidence: string, docs: Record<string, JsonObject | null>, calls: JsonObject[], planted?: string): JsonObject[] {
  const ids = Object.keys(docs);
  const scenario: JsonObject = {
    evidence, sessions: { [SESSION]: { thread: 'thread-5685', name: 'Test agent: finished looks', process: { pid: 4100, start: 1_000 } } },
    panels: Object.fromEntries(ids.map((_, k) => [`p${k}`, { rect: [0, 0, ...SIZE] }])),
    docs: Object.fromEntries(ids.map((id, k) => [id, { panel: `p${k}`, ...(docs[id] ? { document: docs[id] } : {}) }])),
    calls, ...(planted ? { planted } : {}),
  };
  const r = spawnSync(bin, ['run'], { cwd: REPO, input: `${JSON.stringify(scenario)}\n`, encoding: 'utf8', maxBuffer: 2 ** 30, timeout: 1_200_000, killSignal: 'SIGKILL' });
  if (r.error) throw r.error;
  const line = (r.stdout ?? '').split('\n').find((l) => l.startsWith('{')) ?? expect.fail(`deep-show run answers nothing (exit ${r.status}): ${(r.stderr ?? '').slice(-1500)}`);
  const answer = obj(JSON.parse(line) as JsonValue, 'deep-show run: the answer');
  if (planted && answer['ok'] !== true) blocked(`deep-show run refuses the scenario, so the planted program ${planted} isn't built: ${shown(answer)}`);
  expect(answer['ok'], `deep-show run takes the scenario: ${shown(answer)}`).toBe(true);
  return objs(answer['replies'], 'deep-show run: replies');
}
export const presented = (doc: string, document: JsonObject, size: readonly number[]): JsonObject =>
  ({ call: 'deep_show', session: SESSION, doc, document, t: '0s', size: [...size], include: ['issues', 'pixels'] });
export const webExport = (doc: string, out: string): JsonObject => ({ call: 'export', doc, out, video: { codec: 'web' }, track: [] });

export function stillOf(evidence: string, reply: JsonObject, what: string): Image {
  const first = Array.isArray(reply['snapshots']) ? reply['snapshots'][0] : undefined;
  if (!isObject(first) || typeof first['sha256'] !== 'string') blocked(`${what} gives no still: ${shown(reply)}`);
  const sha = first['sha256'];
  return decodePng(readFileSync(join(evidence, sha.slice(0, 2), sha.slice(2))));
}
export interface RefusedLut { what: string; lut: string; code: string }
export const refusedLuts = (evidence: string): RefusedLut[] => [
  { what: 'a LUT missing from the store', lut: sha256('#5685: the LUT no store holds'), code: 'asset_missing' },
  { what: 'a LUT with a NaN in it', lut: keptText(evidence, lutWithNan()), code: 'color.lut_invalid' },
];
export function newDir(root: string, name: string): string {
  const dir = join(root, name);
  mkdirSync(dir, { recursive: true });
  return dir;
}

interface Compared { off: number; all: number; worst: string }
function pixelsApart(a: Image, b: Image): Compared {
  expect([a.width, a.height], 'the two frames are of one size').toEqual([b.width, b.height]);
  const all = a.width * a.height;
  let [off, most, worst] = [0, CODE_VALUES, ''];
  for (let i = 0; i < all; i++) {
    const d = Math.max(...[0, 1, 2].map((c) => Math.abs(a.rgba[i * 4 + c]! - b.rgba[i * 4 + c]!)));
    if (d > CODE_VALUES) off++;
    if (d <= most) continue;
    most = d;
    worst = `(${i % a.width}, ${Math.floor(i / a.width)}): ${[...a.rgba.subarray(i * 4, i * 4 + 3)].join(', ')} where the still has ${[...b.rgba.subarray(i * 4, i * 4 + 3)].join(', ')}`;
  }
  return { off, all, worst };
}
export function unlikeTheStill(drawn: Image, still: Image, what: string): string[] {
  const { off, all, worst } = pixelsApart(drawn, still);
  return (all - off) / all >= DRAWN_ALIKE ? [] : [`${what}: ${off} of ${all} pixels are more than ${CODE_VALUES} code values from the app's still, the worst at ${worst}`];
}
export function everyStageShows(full: Image, without: Record<Stage, Image>): void {
  for (const [stage, still] of Object.entries(without)) {
    const { off, all } = pixelsApart(still, full);
    expect(off / all, `the look's ${stage} changes most of the still's pixels by more than ${CODE_VALUES} code values, so a surface that drops it can't pass`).toBeGreaterThan(0.5);
  }
}
export const wrotePage = (out: string): boolean => existsSync(join(out, 'index.html'));
