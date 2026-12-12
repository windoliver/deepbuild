import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  REPO, arr, derivedOf, isObject, num, obj, oneOfKind, paramOf, runShow, scenario, show, shown,
  type JsonObject, type JsonValue, type Pack,
} from '../433/helpers.ts';

export type { JsonObject };
export type Size = [number, number];
export type V2 = [number, number];
export type V3 = [number, number, number];

export const AC = {
  1: 'AC1 #5519.e513954f',
  2: 'AC2 #5519.a8af1c52',
  3: 'AC3 #5519.f6e75436',
} as const;

export const SLOW = 3_600_000;

export const PACK_NEXT: Pack = { id: 'deepbuild/scene_m', version: '1.2.0', dir: join(REPO, 'packs', 'scene_m-1.2.0') };
export const PACK_PREVIOUS: Pack = { id: 'deepbuild/scene_m', version: '1.1.0', dir: join(REPO, 'packs', 'scene_m-1.1.0') };
const ALIAS = 'Camera3D';
export const CAMERA_KIND = 'scene_m.camera_3d@1';

export type Planted = 'camera_fov_across_wider' | 'camera_position_dropped' | 'camera_planes_auto' | 'camera_offset_dropped' | 'range_word_dropped';

const HERE = dirname(fileURLToPath(import.meta.url));
const fixture = (name: string): JsonObject => obj(JSON.parse(readFileSync(join(HERE, 'fixtures', name), 'utf8')) as JsonValue, `fixtures/${name}`);

const fmt = (x: number): string => (Number.isFinite(x) ? String(Math.round(x * 1e4) / 1e4) : String(x));
export const fmtPoint = (p: readonly number[]): string => `(${p.map(fmt).join(', ')})`;
export const plus = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const centreOf = (size: Size): V2 => [size[0] / 2, size[1] / 2];

export const docId = (n: number): string => `01JB5519D${String(n).padStart(17, '0')}`;

export interface Framing { title: string; size: Size; params: JsonObject; points: V3[] }

function sceneOf(title: string, size: Size, camera: string, all: Record<string, JsonObject>, pack: Pack): JsonObject {
  const items: JsonObject = {};
  Object.entries(all).forEach(([id, item], i) => { items[id] = { id, name: id, order: `a${String(i).padStart(3, '0')}`, ...item }; });
  return {
    format: 1, profile: 'scene', title, description: `${title}, in metres.`, size, camera,
    requires: { modules: { scene3d: '^1' } }, packs: [`${pack.id}@${pack.version}`], items,
  };
}

export const framedDoc = (f: Framing, extra: Record<string, JsonObject> = {}): JsonObject =>
  sceneOf(f.title, f.size, 'shot.camera', { shot: { kind: CAMERA_KIND, params: f.params }, ...extra }, PACK_NEXT);

const STILL_CAMERA: JsonObject = { kind: 'camera@1', params: { projection: 'perspective', position: [6, 5, 8], target: [0, 0, 0], fov: 40 } };

const projectedCall = (doc: string, points: V3[]): JsonObject => ({ call: 'projected', doc, t: '0s', points });
const wordCall = (word: string): JsonObject => ({ call: 'deep_kinds', op: 'word', word });
const installCall = (p: Pack): JsonObject => ({ call: 'install_pack', id: p.id, dir: p.dir });

interface Seen { framing: Framing; shown: JsonObject; projected: JsonObject }

export function frame(bin: string, evidence: string, framings: Framing[], planted?: Planted): { word: JsonObject; seen: Seen[] } {
  const ids = framings.map((_, i) => docId(i + 1));
  const calls: JsonObject[] = [wordCall(ALIAS)];
  framings.forEach((f, i) => calls.push(show(ids[i]!, framedDoc(f)), projectedCall(ids[i]!, f.points)));
  const sc = scenario(evidence, ids, calls, [PACK_NEXT]);
  if (planted) sc['planted'] = planted;
  const [word, ...replies] = runShow(bin, sc);
  return { word: word!, seen: framings.map((framing, i) => ({ framing, shown: replies[2 * i]!, projected: replies[2 * i + 1]! })) };
}

export function wordProblems(reply: JsonObject): string[] {
  return reply['state'] === 'mapped' && reply['target'] === CAMERA_KIND
    ? []
    : [`${ALIAS}: deep_kinds answers ${shown(reply)}, not mapped onto ${CAMERA_KIND}`];
}

export function landings(s: Seen): { points: (V2 | null)[]; problem?: string } {
  const r = s.projected;
  if (r['code'] !== undefined || !Array.isArray(r['points'])) {
    return { points: [], problem: `${s.framing.title}: projected answered ${shown(r)}; the revision was ${shown(s.shown['outcome'])} with issues ${shown(s.shown['issues'])}` };
  }
  const points = arr(r['points'], `${s.framing.title}: projected.points`).map((p, i) => {
    if (p === null) return null;
    const a = arr(p, `${s.framing.title}: projected.points[${i}]`);
    return [num(a[0], `${s.framing.title}: points[${i}][0]`), num(a[1], `${s.framing.title}: points[${i}][1]`)] as V2;
  });
  if (points.length !== s.framing.points.length) return { points, problem: `${s.framing.title}: projected answered ${points.length} points for ${s.framing.points.length}` };
  return { points };
}

export function landingProblems(s: Seen, want: V2[], tolerance: number): string[] {
  const { points, problem } = landings(s);
  if (problem) return [problem];
  return want.flatMap((w, i) => {
    const p = points[i];
    const world = fmtPoint(s.framing.points[i]!);
    if (!p) return [`${s.framing.title}: ${world} m lands nowhere in the frame, not at ${fmtPoint(w)} px`];
    const off = Math.max(Math.abs(p[0] - w[0]), Math.abs(p[1] - w[1]));
    return off <= tolerance ? [] : [`${s.framing.title}: ${world} m lands at ${fmtPoint(p)} px, not ${fmtPoint(w)} px within ${tolerance} px`];
  });
}

export function planeProblems(s: Seen, near: number, far: number): string[] {
  const { found, problem } = oneOfKind(s.shown, 'shot', 'camera@1');
  if (!found) return [`${s.framing.title}: ${problem!}`];
  return ([['near', near], ['far', far]] as const).flatMap(([word, want]) => {
    const v = paramOf(found, word);
    return typeof v === 'number' && Math.abs(v - want) <= 1e-9 ? [] : [`${s.framing.title}: its camera@1 reads ${word} ${shown(v)}, not the stated ${want} m`];
  });
}

function expansionText(reply: JsonObject, instance: string): string {
  const sorted = (v: JsonValue): JsonValue => {
    if (Array.isArray(v)) return v.map(sorted);
    if (isObject(v)) return Object.fromEntries(Object.keys(v).sort().map((k) => [k, sorted(v[k]!)]));
    return v;
  };
  return JSON.stringify(sorted(derivedOf(reply, instance).map((d) => ({ ...d.item, id: d.id }))));
}

function previousDoc(instances: JsonObject): JsonObject {
  const items: Record<string, JsonObject> = { cam: STILL_CAMERA };
  for (const [id, v] of Object.entries(instances)) items[id] = obj(v, `previous.json: instances.${id}`);
  return sceneOf('The previous minor\'s examples', [1920, 1080], 'cam', items, PACK_PREVIOUS);
}

export function previousProblems(bin: string, evidence: string, planted?: Planted): { installs: string[]; expansions: string[] } {
  const recorded = fixture('previous.json');
  const instances = obj(recorded['instances'], 'previous.json: instances');
  const expanded = obj(recorded['expanded'], 'previous.json: expanded');
  const doc = previousDoc(instances);
  const sc = scenario(evidence, [docId(1)], [installCall(PACK_PREVIOUS), installCall(PACK_NEXT), show(docId(1), doc)], []);
  if (planted) sc['planted'] = planted;
  const [previous, next, reply] = runShow(bin, sc);
  const installs = ([[PACK_PREVIOUS, previous!], [PACK_NEXT, next!]] as const).flatMap(([pack, row]) =>
    (row['outcome'] === 'installed' && row['version'] === pack.version ? [] : [`${pack.id}@${pack.version}: install_pack answered ${shown(row)}`]));
  const expansions = Object.keys(instances).flatMap((id) => {
    const now = expansionText(reply!, id);
    const then = JSON.stringify(expanded[id]);
    return now === then ? [] : [`${id}: under ${PACK_PREVIOUS.id}@${PACK_PREVIOUS.version} it expands to ${now.slice(0, 900)}, not as it did at the base: ${then.slice(0, 900)}`];
  });
  return { installs, expansions };
}
