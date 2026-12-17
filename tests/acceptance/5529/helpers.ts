import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect } from 'vitest';
import {
  PACKS, REPO, arr, derivedOf, failsNaming, isObject, none, obj, packAt, refusalProblems, runShow, scenario, sceneDoc, show, shown,
  type Derived, type JsonObject, type JsonValue, type Pack,
} from '../433/helpers.ts';
import { DARK_SKY, PLAIN_LOOK, cameraOf, frameAt, framesOf, matte, requireMetal, runGpu, sessionDoc, view3dCall, within, writeJson, type Size } from '../1634/helpers.ts';
import { project, type Pinhole, type V3 } from '../1634/reference.ts';
import { expansionText } from '../2054/helpers.ts';

export type { JsonObject };

export const AC = {
  1: 'AC1 #5529.789692a6',
  2: 'AC2 #5529.381e8eac',
  3: 'AC3 #5529.48604e5e',
} as const;

export const SLOW = 3_600_000;

const FIRST_PIN = PACKS.lights_cm;
const PACK_NAME = FIRST_PIN.id.split('/')[1]!;
const pinOf = (version: string): Pack => ({ id: FIRST_PIN.id, version, dir: join(REPO, 'packs', `${PACK_NAME}-${version}`) });

export const SURFACE = {
  next: pinOf('1.2.0'),
  old: [pinOf('1.0.0'), pinOf('1.1.0')],
  recipe: `${PACK_NAME}.directional_light@1`,
  oldRecipe: (name: string): string => `${PACK_NAME}.${name}`,
  word: 'DirectionalLight',
  rotation: ({ roll = 0, pitch = 0, yaw = 0 }: { roll?: number; pitch?: number; yaw?: number }): JsonObject => ({ Rotation: [roll, pitch, yaw] }),
  sun: { kind: 'light.sun@1', illuminance: 'illuminance', angle: 'angle', ownIlluminance: 10_000, ownAngle: 0.53 },
  planted: {
    reversed: 'sun_axis_reversed',
    halved: 'sun_diameter_halved',
    lumens: 'sun_lux_as_lumens',
    dropped: 'sun_soft_angle_dropped',
    rewritten: 'old_pin_rewritten',
  },
  discovery: (word: string): JsonObject => ({ call: 'deep_kinds', op: 'word', word }),
  directionMode: 'lights_cameras',
} as const;

export type Planted = (typeof SURFACE.planted)[keyof typeof SURFACE.planted];

const HERE = dirname(fileURLToPath(import.meta.url));
const FIXTURE = obj(JSON.parse(readFileSync(join(HERE, 'fixtures', 'sun.json'), 'utf8')) as JsonValue, 'fixtures/sun.json');
const section = (key: string): JsonObject => obj(FIXTURE[key], `fixtures/sun.json ${key}`);
const casesOf = (key: string): JsonObject[] => arr(section(key)['cases'], `${key}.cases`).map((c, i) => obj(c, `${key}.cases[${i}]`));

export interface Judged { failures: string[]; missing: string[] }

export function blocked(missing: readonly string[], what: string): void {
  if (missing.length > 0) expect.fail(`BLOCKED: ${what}: the observation is missing, which is never a pass:\n  ${missing.join('\n  ')}`);
}
export function holds(j: Judged, what: string): void {
  blocked(j.missing, what);
  none(j.failures, what);
}
export function failsOn(j: Judged, names: readonly string[], what: string): void {
  blocked(j.missing, what);
  failsNaming(j.failures, names, what);
}

function nextMinorMissing(): string[] {
  return existsSync(join(SURFACE.next.dir, 'pack.json')) ? [] : [`${packAt(SURFACE.next)}, the next minor of the centimetre light recipes, has no pack.json at packs/${PACK_NAME}-${SURFACE.next.version}`];
}

const docId = (i: number): string => `01JB5529D${String(i + 1).padStart(17, '0')}`;
const fmt = (v: readonly number[]): string => `(${v.map((x) => Number(x.toPrecision(7))).join(', ')})`;
const sub = (dir: string, name: string): string => { const d = join(dir, name); mkdirSync(d); return d; };

function runCalls(bin: string, evidence: string, calls: JsonObject[], packs: readonly Pack[], planted?: Planted): JsonObject[] {
  const ids = calls.map((_, i) => docId(i));
  const sc = scenario(evidence, ids, calls, packs);
  if (planted) sc['planted'] = planted;
  return runShow(bin, sc);
}
const sunDoc = (title: string, id: string, params: JsonObject): JsonObject => sceneDoc(title, { [id]: { kind: SURFACE.recipe, params } }, [SURFACE.next]);

export function showItems(bin: string, dir: string, planted?: Planted): Map<string, JsonObject> {
  blocked(nextMinorMissing(), 'the expanded item');
  const cases = casesOf('item');
  const calls = cases.map((c, i) => show(docId(i), sunDoc(`A directional light, ${String(c['id'])}`, String(c['id']), obj(c['params'], 'params'))));
  const replies = runCalls(bin, sub(dir, 'items'), calls, [SURFACE.next], planted);
  return new Map(cases.map((c, i) => [String(c['id']), replies[i]!]));
}

const written = (params: JsonObject): string => (Object.keys(params).length === 0 ? 'both omitted' : JSON.stringify(params));

function expandedSun(reply: JsonObject, id: string): { sun?: Derived; all: Derived[]; missing: string[] } {
  if (reply['outcome'] !== 'presented') return { all: [], missing: [`${id}: its revision is ${String(reply['outcome'])}, so nothing expanded; its issues were ${shown(reply['issues'])}`] };
  const all = derivedOf(reply, id);
  if (all.length === 0) return { all, missing: [`${id}: the reply holds no expansion of it`] };
  const suns = all.filter((d) => d.kind === SURFACE.sun.kind);
  return suns.length === 1 ? { sun: suns[0]!, all, missing: [] } : { all, missing: [] };
}

export function oneSun(items: Map<string, JsonObject>): Judged {
  const out: Judged = { failures: [], missing: [] };
  for (const c of casesOf('item')) {
    const id = String(c['id']);
    const { sun, all, missing } = expandedSun(items.get(id)!, id);
    out.missing.push(...missing);
    if (missing.length > 0) continue;
    if (all.length !== 1 || !sun) {
      out.failures.push(`${id}: expands to ${all.map((d) => `${d.id} ${d.kind}`).join(', ')}, not one ${SURFACE.sun.kind}`);
      continue;
    }
    const params = isObject(sun.item['params']) ? sun.item['params'] : {};
    for (const key of ['power', 'range']) {
      if (params[key] !== undefined) out.failures.push(`${id}: its ${SURFACE.sun.kind} carries ${key} ${JSON.stringify(params[key])}, a local light's, which no sun takes`);
    }
  }
  return out;
}

function sunValue(items: Map<string, JsonObject>, key: 'illuminance' | 'angle', word: string, unit: string, own: number): Judged {
  const out: Judged = { failures: [], missing: [] };
  const tolerance = section('item')['tolerance'] as number;
  for (const c of casesOf('item')) {
    const id = String(c['id']);
    const { sun, missing } = expandedSun(items.get(id)!, id);
    if (missing.length > 0 || !sun) {
      out.missing.push(...(missing.length > 0 ? missing : [`${id}: no one ${SURFACE.sun.kind} to read its ${SURFACE.sun[key]} from`]));
      continue;
    }
    const want = c[key] as number;
    const value = isObject(sun.item['params']) ? sun.item['params'][SURFACE.sun[key]] : undefined;
    const read = typeof value === 'number' ? value : own;
    const said = typeof value === 'number' ? `${read} ${unit}` : `no ${SURFACE.sun[key]}, so the sun's own ${own} ${unit}`;
    if (!(Math.abs(read - want) <= tolerance)) out.failures.push(`${id}: ${word} ${written(obj(c['params'], 'params'))}: its ${SURFACE.sun.kind} has ${said}, not ${want} ${unit} within ${tolerance}`);
  }
  return out;
}
export const illuminance = (items: Map<string, JsonObject>): Judged => sunValue(items, 'illuminance', 'Intensity', 'lx', SURFACE.sun.ownIlluminance);
export const diameter = (items: Map<string, JsonObject>): Judged => sunValue(items, 'angle', 'LightSourceAngle', '°', SURFACE.sun.ownAngle);

const turnOf = (c: JsonObject): { pitch?: number; yaw?: number } =>
  ({ ...(typeof c['pitch'] === 'number' ? { pitch: c['pitch'] } : {}), ...(typeof c['yaw'] === 'number' ? { yaw: c['yaw'] } : {}) });
const directionParams = (c: JsonObject): JsonObject => (Object.keys(turnOf(c)).length === 0 ? {} : SURFACE.rotation(turnOf(c)));
const rotationSaid = (c: JsonObject): string =>
  (Object.entries(turnOf(c)) as [string, number][]).map(([k, v]) => `input ${k} ${v > 0 ? '+' : ''}${v}°`).join(', ') || 'identity';

export function showDirections(bin: string, dir: string, planted?: Planted): Map<string, JsonObject> {
  blocked(nextMinorMissing(), 'the evaluated direction');
  requireMetal();
  const cases = casesOf('direction');
  const calls = cases.map((c, i) => ({
    ...show(docId(i), sunDoc(`A directional light, ${String(c['id'])}`, String(c['id']), directionParams(c))),
    mode: SURFACE.directionMode, t: '0s', size: [480, 320],
  }));
  const replies = runCalls(bin, sub(dir, 'directions'), calls, [SURFACE.next], planted);
  return new Map(cases.map((c, i) => [String(c['id']), replies[i]!]));
}

export function direction(replies: Map<string, JsonObject>): Judged {
  const out: Judged = { failures: [], missing: [] };
  const tolerance = section('direction')['tolerance'] as number;
  for (const c of casesOf('direction')) {
    const id = String(c['id']);
    const reply = replies.get(id)!;
    if (reply['outcome'] !== 'presented') {
      out.missing.push(`${id}: its revision is ${String(reply['outcome'])} (${String(reply['code'] ?? '')}), so no light was evaluated; its issues were ${shown(reply['issues'])}`);
      continue;
    }
    const rows = Array.isArray(reply['drawn']) ? reply['drawn'].filter((r): r is JsonObject => isObject(r) && r['what'] === 'light' && r['kind'] === 'sun') : [];
    const dir = rows.length === 1 ? rows[0]!['dir'] : undefined;
    if (!Array.isArray(dir) || dir.length !== 3 || !dir.every((x) => typeof x === 'number')) {
      out.missing.push(`${id}: ${SURFACE.directionMode} reads ${rows.length} evaluated suns, so no direction of travel; its rows were ${shown(reply['drawn'])}`);
      continue;
    }
    const want = c['travels'] as V3;
    const got = dir as number[];
    if ([0, 1, 2].some((k) => !(Math.abs(got[k]! - want[k]!) <= tolerance))) {
      out.failures.push(`${id}: at ${rotationSaid(c)} the light travels ${fmt(got)}, not ${fmt(want)} within ${tolerance} per component`);
    }
  }
  return out;
}

export const LIT_SIZE: Size = [640, 360];
export const SLAB = 0.02;
interface Plate { id: string; distance: number; x: number; side: number }
const platesOf = (): Plate[] => arr(section('lit')['plates'], 'lit.plates').map((p, i) => {
  const o = obj(p, `lit.plates[${i}]`);
  return { id: String(o['id']), distance: o['distance'] as number, x: o['x'] as number, side: o['side'] as number };
});
const FRONT_VIEW: Pinhole = { position: [0, 0, -4], target: [0, 0, 0], fov: 60, size: LIT_SIZE, near: 0.05 };
const backView = (p: Plate): Pinhole => ({ position: [p.x, 0, p.distance + 6], target: [p.x, 0, 0], fov: 60, size: LIT_SIZE, near: 0.05 });
const plateItem = (p: Plate): JsonObject => ({ kind: 'mark.box@1', params: { size: [p.side, p.side, SLAB] }, at: { pos: [p.x, 0, p.distance + SLAB / 2] }, material: 'white' });

export function litSun(items: Map<string, JsonObject>): { sun?: JsonObject; missing: string[] } {
  const id = String(section('lit')['sun']);
  const { sun, missing } = expandedSun(items.get(id)!, id);
  if (!sun) return { missing: missing.length > 0 ? missing : [`${id}: no one ${SURFACE.sun.kind} to light the plates with`] };
  const light: JsonObject = { kind: sun.kind, params: sun.item['params'] ?? {} };
  if (sun.item['at'] !== undefined) light['at'] = sun.item['at'];
  return { sun: light, missing: [] };
}

export function litSide(gpu: string, dir: string, items: Map<string, JsonObject>): Judged {
  const out: Judged = { failures: [], missing: [] };
  const { sun, missing } = litSun(items);
  if (!sun) return { failures: [], missing };
  requireMetal();
  const lit = section('lit');
  const plates = platesOf();
  const back = plates.find((p) => p.id === lit['back'])!;
  const dark = lit['dark'] as number;
  const gpuDir = sub(dir, 'lit');
  const items3d = (cam: Pinhole): Record<string, JsonObject> => {
    const all: Record<string, JsonObject> = { cam: cameraOf(cam), sky: DARK_SKY, white: matte(lit['albedo'] as number), sun };
    for (const p of plates) all[p.id] = plateItem(p);
    return all;
  };
  const front = writeJson(gpuDir, 'front', sessionDoc('lit-front-5529', LIT_SIZE, 'work_product', items3d(FRONT_VIEW)));
  const behind = writeJson(gpuDir, 'back', sessionDoc('lit-back-5529', LIT_SIZE, 'work_product', items3d(backView(back))));
  const replies = runGpu(gpu, gpuDir, [front, behind].map((doc) => view3dCall({ doc, look: PLAIN_LOOK, size: LIT_SIZE, targets: ['linear', 'ids'] })));
  const read = (reply: JsonObject, view: Pinhole, p: Plate, z: number, what: string): number | undefined => {
    const f = frameAt(framesOf(gpuDir, reply, LIT_SIZE, what), 0, what);
    if (!f.linear || !f.ids) { out.missing.push(`${p.id}: ${what} holds no linear or object-ID target`); return undefined; }
    const [px, py] = project(view, [p.x, 0, z]);
    const [x, y] = [Math.floor(px), Math.floor(py)];
    if (!within(f.ids, p.id, x, y, 1)) { out.missing.push(`${p.id}: ${what}: the pixels about (${x}, ${y}), where its face's centre lands, show ${String(f.ids.at(x, y))}, not ${p.id}`); return undefined; }
    let sum = 0;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const c = f.linear.at(x + dx, y + dy); sum += (c[0] + c[1] + c[2]) / 3; }
    return sum / 9;
  };
  for (const p of plates) {
    const v = read(replies[0]!, FRONT_VIEW, p, p.distance, 'the view of the faces toward the source');
    if (v !== undefined && !(v > dark)) out.failures.push(`${p.id}: its face toward the source, ${p.distance} m along the light, reads ${v}: it receives no direct light`);
  }
  const v = read(replies[1]!, backView(back), back, back.distance + SLAB, 'the view of the back faces');
  if (v !== undefined && !(Math.abs(v) <= dark)) out.failures.push(`${back.id}: its back face reads ${v}, so it receives direct light, not none`);
  return out;
}

export interface Observed { one: Judged; illuminance: Judged; diameter: Judged; direction: Judged; lit: Judged }
export function observe(showBin: string, gpuBin: string, dir: string, planted?: Planted): Observed {
  const items = showItems(showBin, dir, planted);
  return {
    one: oneSun(items), illuminance: illuminance(items), diameter: diameter(items),
    direction: direction(showDirections(showBin, dir, planted)), lit: litSide(gpuBin, dir, items),
  };
}
export function holdsAll(o: Observed, keys: readonly (keyof Observed)[], what: string): void {
  for (const k of keys) holds(o[k], `${what}: ${k}`);
}

export const REFUSED = section('refused');
export function showWordAndRefusal(bin: string, dir: string, planted?: Planted): { word: JsonObject; refused: JsonObject } {
  blocked(nextMinorMissing(), 'discovery and the refusal');
  const [word, refused] = runCalls(bin, sub(dir, 'word'), [
    SURFACE.discovery(SURFACE.word),
    show(docId(1), sunDoc('A directional light with a control no recipe maps', String(REFUSED['id']), obj(REFUSED['params'], 'refused.params'))),
  ], [SURFACE.next], planted);
  return { word: word!, refused: refused! };
}

export function discovery(answer: JsonObject): Judged {
  const out: Judged = { failures: [], missing: [] };
  const conversion = typeof answer['conversion'] === 'string' ? answer['conversion'] : '';
  if (answer['state'] !== 'mapped') out.failures.push(`${SURFACE.word}: deep_kinds answers ${shown(answer)}, not the word mapped`);
  if (answer['target'] !== SURFACE.recipe) out.failures.push(`${SURFACE.word}: deep_kinds maps it to ${JSON.stringify(answer['target'])}, not ${SURFACE.recipe}`);
  if (!/\b(lux|lx)\b/i.test(conversion)) out.failures.push(`${SURFACE.word}: its conversion ${JSON.stringify(conversion)} names no lux`);
  if (!/°|\bdeg(ree)?s?\b/i.test(conversion)) out.failures.push(`${SURFACE.word}: its conversion ${JSON.stringify(conversion)} names no degrees`);
  return out;
}
export const refusal = (reply: JsonObject): Judged => ({ failures: refusalProblems(reply, String(REFUSED['id']), String(REFUSED['word'])), missing: [] });

const OLD = section('old_pins');
export const pinnedAt = (id: string, pin: Pack): string => `${id} pinned at ${packAt(pin)}`;
export function showOldPins(bin: string, dir: string, planted?: Planted): Map<string, JsonObject> {
  blocked(nextMinorMissing(), 'the old pins');
  const items: Record<string, JsonObject> = {};
  for (const c of casesOf('old_pins')) items[String(c['id'])] = { kind: SURFACE.oldRecipe(String(c['recipe'])), params: c['params']! };
  const calls = SURFACE.old.map((pin, i) => show(docId(i), sceneDoc(`A point and a spot light pinned at ${pin.version}`, items, [pin])));
  const replies = runCalls(bin, sub(dir, 'old'), calls, [...SURFACE.old, SURFACE.next], planted);
  return new Map(SURFACE.old.map((pin, i) => [pin.version, replies[i]!]));
}
export function oldPins(replies: Map<string, JsonObject>): Judged {
  const out: Judged = { failures: [], missing: [] };
  const before = obj(OLD['expanded'], 'old_pins.expanded');
  for (const pin of SURFACE.old) {
    const reply = replies.get(pin.version)!;
    const recorded = obj(before[pin.version], `old_pins.expanded.${pin.version}`);
    for (const c of casesOf('old_pins')) {
      const id = String(c['id']);
      const at = pinnedAt(id, pin);
      if (reply['outcome'] !== 'presented') { out.missing.push(`${at}: the revision is ${String(reply['outcome'])}; its issues were ${shown(reply['issues'])}`); continue; }
      if (derivedOf(reply, id).length === 0) { out.missing.push(`${at}: the reply holds no expansion of it`); continue; }
      const now = expansionText(reply, id);
      if (now !== recorded[id]) out.failures.push(`${at}: ${SURFACE.oldRecipe(String(c['recipe']))} now expands to ${now.slice(0, 900)}, not as at the base: ${String(recorded[id]).slice(0, 900)}`);
    }
  }
  return out;
}
