import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect } from 'vitest';
import {
  AGENT, FLICKS, FULL, REPO, TIMEOUT, failsNaming, inconclusive, isObject, none, obj, present, presented, putEvidence, runShow,
  scenarioOf as worldOf, sha256, show, solidPng, str, useShow, useTemp, type JsonObject, type JsonValue,
} from '../169/helpers.ts';

export {
  FULL, TIMEOUT, failsNaming, inconclusive, isObject, none, obj, present, presented, putEvidence, runShow, sha256, show, str, useShow, useTemp, worldOf,
};
export type { JsonObject, JsonValue };

export const AC = {
  ac1: '#1216.9513b573',
  ac2: '#1216.15c8e338',
  ac3: '#1216.e3ed361c',
  ac4: '#1216.61674755',
  ac5: '#1216.93a68498',
  ac6: '#1216.6e2191cf',
  ac7: '#1216.f4d7701a',
  ac8: '#1216.c11c2410',
  ac9: '#1216.daab9cfb',
} as const;

const FPS = 60;
const STEP = FLICKS / FPS;
export const LINE = 'disclosure';
const SIZE: [number, number] = [1920, 1080];
export const PLANTED = {
  lineFromDocument: 'certainty_line_from_document',
  coverFromColor: 'certainty_cover_from_color',
  faintLine: 'certainty_line_faint',
} as const;

export const entry = (k: number, control: string, value: JsonValue, seq = 0): JsonObject => ({ t: k * STEP, seq, control, value, writer: 'you', player: 1 });
export const names = (text: string | null, word: string): boolean => text !== null && new RegExp(`\\b${word}\\b`, 'i').test(text);
export const collapse = (s: string): string => s.replace(/\s+/g, ' ').trim();

export function samples(seed: number, count: number, max: number): number[] {
  let s = seed >>> 0;
  const next = (): number => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s; };
  const picked = new Set<number>();
  while (picked.size < count) picked.add(next() % max);
  return [...picked].sort((a, b) => a - b);
}
export function shuffled<T>(list: readonly T[], seed: number): T[] {
  const out = [...list];
  let s = seed >>> 0;
  for (let i = out.length - 1; i > 0; i--) {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    const j = s % (i + 1);
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}

type V3 = [number, number, number];
type Rgb = [number, number, number];
const LAYER = 'you-main';
const LICENSE: JsonObject = { id: 'CC0-1.0', terms: 'Public domain dedication.', shareable: true, credit: 'Made by the #1216 acceptance tests at test time.' };
const ulid = (prefix: string, n: number): string => `${prefix}${String(n).padStart(26 - prefix.length, '0')}`;
export const docId = (n: number): string => ulid('01JB1216D', n);

const unlit = (color: Rgb, extra: JsonObject = {}): JsonObject =>
  ({ kind: 'material@1', params: { base_color: [...color, 1], unlit: true, alpha_mode: 'opaque', alpha: 1, ...extra } });
const seeThrough = (color: Rgb, alpha: number): JsonObject =>
  ({ kind: 'material@1', params: { base_color: [...color, 1], unlit: true, alpha_mode: 'blend', alpha } });
const box = (size: V3, pos: V3, material: string, extra: JsonObject = {}): JsonObject =>
  ({ kind: 'mark.box@1', params: { size }, at: { pos }, material, ...extra });
const ortho = (target: V3, viewWidth: number): JsonObject =>
  ({ kind: 'camera@1', params: { projection: 'orthographic', position: [target[0], target[1], 20], target, view_width: viewWidth, near: 0.1, far: 100 } });
const withIds = (items: Record<string, JsonObject>, prefix: string): JsonObject =>
  Object.fromEntries(Object.entries(items).map(([id, item], k) => [id, { id, name: id, order: `${prefix}${String(k).padStart(4, '0')}`, ...item }]));
function card(part: string, anchor: string, title: string): Record<string, JsonObject> {
  const frame = `card-${part}-frame`;
  return {
    [frame]: { kind: 'frame@1', params: { box: [0, 0, 220, 64] } },
    [`card-${part}-back`]: { kind: 'rect@1', parent: frame, params: { box: [0, 0, 220, 64], paint: { fill: { role: 'raised' } } } },
    [`card-${part}-title`]: { kind: 'text@1', parent: frame, params: { text: title, font: 'body', size: 20, box: { w: 196, h: 28 }, paint: { fill: { role: 'ink' } } }, at: { pos: [12, 8, 0] } },
    [`card-${part}`]: { kind: 'overlay.frame@1', params: { frame, anchor: { item: anchor, point: [0, 0, 0] }, offset: [0, 0] } },
  };
}
const cardOf = (part: string): string => `card-${part}`;

function envelope(id: string, title: string, size: [number, number], items: Record<string, JsonObject>, extra: JsonObject = {}): JsonObject {
  return {
    format: 1, id, profile: 'scene', title, description: `${title}: a fixture of the #1216 acceptance tests.`, size, camera: 'cam', seed: 1216,
    transport: { span: '10s', frame_rate: [FPS, 1] }, requires: { modules: { scene3d: '^1', marks2d: '^1', input: '^1' } },
    ...extra, items: withIds(items, 'a'),
  };
}
function stored(document: JsonObject): JsonObject {
  const out = JSON.parse(JSON.stringify(document)) as JsonObject;
  out['layers'] = { [LAYER]: { writer: 'you:you', title: 'You', order: 'a0' } };
  for (const item of Object.values(obj(out['items'], 'items'))) if (isObject(item)) item['layer'] = LAYER;
  return out;
}

export const MURAL = solidPng(64, 48, [40, 90, 200]);
const MURAL_SHA = sha256(MURAL);
export const MURAL_RECEIPT = sha256(Buffer.from('the #1216 mural texture job'));
const madeBy = (input: JsonObject, prompt: string, task: string): JsonObject =>
  ({ tool: 'gen-hosted', version: '1.0.0', input, model: 'hosted-model', prompt, cost: { credits: 10, usd: 0.2 }, synthetic: true, tasks: [task] });
const MURAL_MADE_BY = madeBy({}, 'a faded fresco of a harvest scene', 'task-mural');
const doneJob = (kind: string, key: string, output: string, sha: string, made: JsonObject, inputs: JsonObject): JsonObject => ({
  status: 'done', outputs: { [output]: { sha256: sha, made_by: made, license: { name: 'CC0-1.0', allows: ['share', 'modify', 'commercial'] } } },
  receipt: { kind, tool: 'gen-hosted@1.0.0', key, build: null, cache: 'miss', inputs, triple: 'aarch64-apple-darwin', same_bytes: false },
});
export const MURAL_JOB = doneJob('texture', MURAL_RECEIPT, 'texture', MURAL_SHA, MURAL_MADE_BY, {});

const CLIFF = { kind: 'measured', cite: ['Site survey of the cliff face'], accuracy: { value: 0.5, method: 'survey' } };
const ROOF_TILES = ['roof-tile-1', 'roof-tile-2', 'roof-tile-3', 'roof-tile-4'];
export const UNMARKED_TILE = 'roof-tile-4';

interface HallOptions {
  depicts?: boolean;
  initially?: 'now' | 'restored';
  view?: 'whole' | 'cliff';
  unmarkedTile?: boolean;
  muralKind?: 'generated' | 'documented';
  film?: boolean;
}
export function hall(doc: string, o: HallOptions = {}): JsonObject {
  const items: Record<string, JsonObject> = {
    cam: o.view === 'cliff' ? ortho([-7.4, -1, 0], 3.6) : ortho([0, 0, 0], 19.2),
    rock: unlit([0.35, 0.3, 0.25]),
    stone: unlit([0.8, 0.75, 0.6]),
    slate: unlit([0.5, 0.15, 0.1]),
    paint: unlit([1, 1, 1], { maps: { base_color: MURAL_SHA } }),
    cliff: box([4, 8, 2], [-7.4, -1, -1], 'rock', { certainty: CLIFF }),
    'hall-front': box([8, 5.5, 0.3], [0, -2.25, 0], 'stone', { certainty: { kind: 'documented', cite: ['Front elevation drawing of the hall'] } }),
    mural: box([4, 3, 0.02], [0, -2, 0.2], 'paint', { certainty: { kind: o.muralKind ?? 'generated' } }),
    ...card('cliff', 'cliff', 'Cliff'),
    ...card('hall-front', 'hall-front', 'Hall front'),
    ...card('mural', 'mural', 'Mural'),
  };
  ROOF_TILES.forEach((tile, k) => {
    const loose = o.unmarkedTile && tile === UNMARKED_TILE;
    items[tile] = box([2.56, 2.43, 0.3], [-3.84 + 2.56 * k, 1.715, 0], 'slate', loose ? {} : { parent: 'roof' });
  });
  const roofCard = card('roof', 'roof-tile-2', 'Roof');
  Object.assign(items, roofCard);
  const patch = [...ROOF_TILES, ...Object.keys(roofCard)].map((id) => ({ op: 'delete', id }));
  const extra: JsonObject = {
    ...(o.depicts === false ? {} : { depicts: 'real' }),
    assets: { 'mural-texture': { sha256: MURAL_SHA, license: LICENSE, made_by: MURAL_MADE_BY } },
    assemblies: { roof: { parent: null, at: { pos: [0, 0, 0] }, certainty: { kind: 'inferred' } } },
    variants: { state: { default: o.initially ?? 'now', options: [{ name: 'now', label: 'As it stands', patch }, { name: 'restored', label: 'Restored', patch: [] }] } },
    controls: { state: { kind: 'choice', class: 'document', label: 'State', role: 'radiogroup', variant: 'state', options: ['now', 'restored'] } },
    ...(o.film ? { profile: 'film', safe: 24, transport: { frame_rate: `${FPS}/1`, span: '10s', reduced_motion: 'hold' } } : {}),
  };
  return envelope(doc, 'The cliff and the hall', SIZE, items, extra);
}

const COVER_SIZE: [number, number] = [1000, 500];
export const VAULT = 'vault';
export function coverFixture(doc: string, inferred: { size: [number, number] }, wall: 'opaque' | 'see-through'): JsonObject {
  const items: Record<string, JsonObject> = {
    cam: ortho([0, 0, 0], 10),
    stone: wall === 'opaque' ? unlit([0.8, 0.75, 0.6]) : seeThrough([0.9, 0.1, 0.1], 0.5),
    ground: unlit([0.2, 0.25, 0.2]),
    plaster: unlit([0.6, 0.6, 0.65]),
    ...(wall === 'see-through' ? { 'back-wall': box([10, 5, 0.2], [0, 0, -2], 'ground', { certainty: { kind: 'documented', cite: ['Plan of the crypt'] } }) } : {}),
    wall: box([10, 5, 0.2], [0, 0, wall === 'opaque' ? -1 : 1], 'stone', { certainty: { kind: 'documented', cite: ['Plan of the crypt'] } }),
    [VAULT]: box([inferred.size[0], inferred.size[1], 0.2], [0, 0, 0], 'plaster', { certainty: { kind: 'inferred' } }),
  };
  return envelope(doc, 'A vault in a wall', COVER_SIZE, items, { depicts: 'real', disclosure: { min_cover: 0.005 } });
}

const PHOTOS = [solidPng(32, 32, [120, 110, 100]), solidPng(32, 32, [100, 110, 120])];
const PHOTO_SHAS = PHOTOS.map((p) => sha256(p));
const TEXT_PROMPT = 'a weathered stone statue of a seated figure';
interface Mesh { positions: V3[]; triangles: [number, number, number][] }
function panel(z: number, n: number): Mesh {
  const positions: V3[] = [];
  const triangles: [number, number, number][] = [];
  for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) positions.push([-0.5 + i / n, -0.8 + (1.6 * j) / n, z]);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const a = j * (n + 1) + i;
    triangles.push([a, a + 1, a + n + 2], [a, a + n + 2, a + n + 1]);
  }
  return { positions, triangles };
}
function gltf(m: Mesh): Buffer {
  const pos = Buffer.alloc(m.positions.length * 12);
  const idx = Buffer.alloc(m.triangles.length * 12);
  m.positions.forEach((p, i) => p.forEach((v, k) => pos.writeFloatLE(v, i * 12 + k * 4)));
  m.triangles.forEach((t, i) => t.forEach((v, k) => idx.writeUInt32LE(v, i * 12 + k * 4)));
  const lo = [0, 1, 2].map((k) => Math.min(...m.positions.map((p) => Math.fround(p[k]!))));
  const hi = [0, 1, 2].map((k) => Math.max(...m.positions.map((p) => Math.fround(p[k]!))));
  return Buffer.from(JSON.stringify({
    asset: { version: '2.0', generator: 'gen-hosted 1.0.0' }, scene: 0, scenes: [{ nodes: [0] }], nodes: [{ mesh: 0 }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0 }, indices: 1, mode: 4 }] }],
    accessors: [
      { bufferView: 0, componentType: 5126, count: m.positions.length, type: 'VEC3', min: lo, max: hi },
      { bufferView: 1, componentType: 5125, count: m.triangles.length * 3, type: 'SCALAR' },
    ],
    bufferViews: [{ buffer: 0, byteOffset: 0, byteLength: pos.length }, { buffer: 0, byteOffset: pos.length, byteLength: idx.length }],
    buffers: [{ byteLength: pos.length + idx.length, uri: `data:application/octet-stream;base64,${Buffer.concat([pos, idx]).toString('base64')}` }],
  }));
}
export const OFFSET = 0.003;
const REFERENCE = gltf(panel(0, 16));
export const REFERENCE_SHA = sha256(REFERENCE);
const REBUILT = gltf(panel(OFFSET, 16));
const REBUILT_SHA = sha256(REBUILT);
const TEXT_MESH = gltf(panel(0.004, 16));
const TEXT_MESH_SHA = sha256(TEXT_MESH);
const REBUILT_RECEIPT = sha256(Buffer.from('the #1216 statue mesh job from photographs'));
const TEXT_RECEIPT = sha256(Buffer.from('the #1216 statue mesh job from a prompt'));
const REBUILT_MADE_BY = madeBy({ image: PHOTO_SHAS }, '', 'task-statue-photos');
const TEXT_MADE_BY = madeBy({}, TEXT_PROMPT, 'task-statue-prompt');
export const REBUILT_JOB = doneJob('mesh', REBUILT_RECEIPT, 'mesh', REBUILT_SHA, REBUILT_MADE_BY, { image: PHOTO_SHAS });
export const TEXT_JOB = doneJob('mesh', TEXT_RECEIPT, 'mesh', TEXT_MESH_SHA, TEXT_MADE_BY, {});
export const STATUE = 'statue';
export const CHAMFER_KIND = 'mesh.reference_chamfer';

export function statue(doc: string, from: 'photos' | 'prompt', accuracy: JsonObject): JsonObject {
  const sha = from === 'photos' ? REBUILT_SHA : TEXT_MESH_SHA;
  const items: Record<string, JsonObject> = {
    cam: ortho([0, 0, 0], 4),
    bronze: unlit([0.55, 0.4, 0.25]),
    [STATUE]: { kind: 'mesh.asset@1', params: { sha256: sha, node: 0 }, material: 'bronze', certainty: { kind: 'photo_rebuilt', accuracy } },
  };
  return envelope(doc, 'A statue rebuilt from photographs', [640, 360], items, {
    depicts: 'real',
    assets: { 'statue-mesh': { sha256: sha, license: LICENSE, made_by: from === 'photos' ? REBUILT_MADE_BY : TEXT_MADE_BY } },
  });
}

export interface Row { id: string; result: string; issues: JsonObject[]; raw: JsonObject }
export interface Judgement { result: string; rows: Row[]; raw: JsonObject }
const claimId = (n: number): string => `claim:${ulid('01JB1216C', n)}`;
const reqId = (n: number, k: number): string => `req:${ulid('01JB1216Q', n * 10 + k)}`;
export const HONEST: JsonObject = { kind: 'honest_numbers' };
export const AUDIT: JsonObject = { kind: 'film.audit' };
interface Judged { doc: string; document: JsonObject; checks: JsonObject[] }

export function judge(bin: string, evidence: string, judged: readonly Judged[], o: { jobs?: JsonObject[]; stored?: Buffer[]; planted?: string } = {}): Judgement[] {
  for (const bytes of [MURAL, ...PHOTOS, REFERENCE, REBUILT, TEXT_MESH, ...(o.stored ?? [])]) putEvidence(evidence, bytes);
  const docs: JsonObject = {};
  const claims: JsonObject = {};
  judged.forEach((j, n) => {
    docs[j.doc] = { panel: 'main', document: stored(j.document) };
    claims[claimId(n + 1)] = { session: AGENT.id, deliverables: [j.doc], requirements: j.checks.map((check, k) => ({ id: reqId(n + 1, k), check })) };
  });
  const sc: JsonObject = {
    ...worldOf({ evidence, docs: [], calls: judged.map((_, n) => ({ call: 'verdict', claim: claimId(n + 1) })), ...(o.planted ? { planted: o.planted } : {}) }),
    docs, claims, jobs: o.jobs ?? [],
  };
  const replies = runShow(bin, sc, `the verdicts${o.planted ? ` (planted ${o.planted})` : ''}`);
  return judged.map((j, n) => {
    const reply = obj(replies[n], `the verdict on ${j.doc}`);
    const rows = j.checks.map((_, k) => {
      const raw = (Array.isArray(reply['requirements']) ? reply['requirements'] : []).filter(isObject).find((r) => r['id'] === reqId(n + 1, k));
      return { id: reqId(n + 1, k), result: String(raw?.['result'] ?? 'missing'), issues: (Array.isArray(raw?.['issues']) ? raw['issues'] : []).filter(isObject), raw: raw ?? {} };
    });
    return { result: String(reply['result']), rows, raw: reply };
  });
}

const strings = (v: JsonValue | undefined): string[] => typeof v === 'string' ? [v] : Array.isArray(v) ? v.flatMap(strings) : isObject(v) ? Object.values(v).flatMap(strings) : [];
export const numbers = (v: JsonValue | undefined): number[] => typeof v === 'number' ? [v] : Array.isArray(v) ? v.flatMap(numbers) : isObject(v) ? Object.values(v).flatMap(numbers) : [];
const namesItem = (v: string, id: string): boolean => v === id || v.startsWith(`${id}#`) || v.startsWith(`${id}/`);
export function mentions(issue: JsonObject, id: string): boolean {
  const { what: _what, fix: _fix, ...rest } = issue;
  return strings(rest).some((s) => namesItem(s, id));
}
export const isError = (issue: JsonObject): boolean => issue['severity'] === 'error';
export const rowLine = (row: Row): string => `${row.result} ${show(row.issues, 2000)}`;

export function refusedNaming(row: Row | undefined, what: string, match: (issue: JsonObject) => boolean, subject: string): string[] {
  if (!row) return [`${what}: no row in the verdict, so nothing names ${subject}`];
  const failures: string[] = [];
  if (row.result !== 'FAIL') failures.push(`${what}: the row is ${row.result}, not FAIL: ${rowLine(row)}`);
  if (!row.issues.some((i) => isError(i) && match(i))) failures.push(`${what}: no error names ${subject}: ${rowLine(row)}`);
  return failures;
}

export interface Seen { line: string | null; texts: Record<string, string> }
function seenOf(reply: JsonObject | undefined, what: string): Seen {
  const r = obj(reply, what);
  const texts = Object.fromEntries(Object.entries(isObject(r['texts']) ? r['texts'] : {}).filter((e): e is [string, string] => typeof e[1] === 'string'));
  return { line: texts[LINE] ?? null, texts };
}
const evalAt = (doc: string, k: number, track?: JsonObject[]): JsonObject => ({ call: 'eval', doc, t: k * STEP, texts: true, ...(track ? { track } : {}) });

export function look(bin: string, evidence: string, doc: string, document: JsonObject, frames: readonly number[], o: { track?: JsonObject[]; planted?: string } = {}): Seen[] {
  putEvidence(evidence, MURAL);
  const what = `${doc} at frames ${frames.slice(0, 6).join(', ')}${frames.length > 6 ? ', …' : ''}${o.planted ? ` (planted ${o.planted})` : ''}`;
  const r = runShow(bin, worldOf({ evidence, docs: [doc], calls: [present(doc, document), ...frames.map((k) => evalAt(doc, k, o.track))], ...(o.planted ? { planted: o.planted } : {}) }), what);
  presented(r[0], `${what}: the document`);
  return frames.map((k, i) => seenOf(r[i + 1], `${what}: eval at frame ${k}`));
}

export function badged(seen: Seen, part: string, word: string): boolean {
  const prefix = cardOf(part);
  return Object.entries(seen.texts).some(([id, text]) => (id === prefix || id.startsWith(`${prefix}-`) || id.startsWith(`${prefix}#`) || id.startsWith(`${prefix}/`)) && names(text, word));
}

export const TASTE = join(REPO, 'tests', 'acceptance', '1216', 'TASTE.json');
export const PICTURES = join(REPO, 'docs', 'evidence', '1216');
export function readTaste(): JsonObject | null {
  if (!existsSync(TASTE)) return null;
  let v: JsonValue;
  try { v = JSON.parse(readFileSync(TASTE, 'utf8')) as JsonValue; } catch (e) { return expect.fail(`TASTE.json is not JSON: ${(e as Error).message}`); }
  return obj(v, 'TASTE.json');
}
export const getEvidence = (evidence: string, h: string): Buffer => readFileSync(join(evidence, h.slice(0, 2), h.slice(2)));
