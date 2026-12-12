import { mkdirSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect } from 'vitest';
import {
  PACKS, REPO, arr, isObject, obj, oneOfKind, packAt, paramOf, runShow, scenario, sceneDoc, show, shown,
  type Derived, type JsonObject, type JsonValue, type Pack,
} from '../433/helpers.ts';
import {
  DARK_SKY, cameraOf, frameAt, framesOf, inconclusive, lane, look, matte, requireMetal, runGpu, sessionDoc,
  view3dCall, within, writeJson, type Size,
} from '../1634/helpers.ts';
import { EV_TODAY, autoRange, project, rad, type Pinhole, type V3 } from '../1634/reference.ts';

export type { JsonObject, Pack };

export const AC = {
  1: 'AC1 #5528.f0686038',
  2: 'AC2 #5528.2606b167',
  3: 'AC3 #5528.23a8cf6e',
} as const;

export const SLOW = 3_600_000;

export const WORD = 'AttenuationRadius';
export const INVERSE_SQUARE = 'bUseInverseSquaredFalloff';
export const TOLERANCE = 1e-6;
export const OWN_RADIUS = 0.05;
export const ZERO = 1e-5;

export type Twin = 'range_word_dropped' | 'attenuation_radius_copied_as_metres' | 'attenuation_radius_in_source_radius';
export const TWINS: readonly Twin[] = ['range_word_dropped', 'attenuation_radius_copied_as_metres', 'attenuation_radius_in_source_radius'];

export const PACK_NAME = 'lights_cm';
export const FIRST: Pack = PACKS.lights_cm;

const FOLDER = new RegExp(`^${PACK_NAME}-(\\d+)\\.(\\d+)\\.(\\d+)$`);
const byVersion = (a: readonly number[], b: readonly number[]): number => a[0]! - b[0]! || a[1]! - b[1]! || a[2]! - b[2]!;

export function packUnderTest(): Pack {
  const versions = readdirSync(join(REPO, 'packs')).flatMap((name) => {
    const m = FOLDER.exec(name);
    return m ? [[Number(m[1]), Number(m[2]), Number(m[3])]] : [];
  }).sort(byVersion);
  const newest = versions[versions.length - 1];
  expect(newest !== undefined && byVersion(newest, [1, 0, 0]) > 0, `packs/ holds a folder ${PACK_NAME}-<version> newer than ${PACK_NAME}-1.0.0, the next version of the PointLight and SpotLight recipes; it holds ${versions.map((v) => `${PACK_NAME}-${v.join('.')}`).join(', ') || 'none'}`).toBe(true);
  const version = newest!.join('.');
  return { id: `deepbuild/${PACK_NAME}`, version, dir: join(REPO, 'packs', `${PACK_NAME}-${version}`) };
}

export type Alias = 'PointLight' | 'SpotLight';
export const KIND: Record<Alias, string> = { PointLight: 'light.point@1', SpotLight: 'light.spot@1' };

const readJson = (path: string): JsonObject => obj(JSON.parse(readFileSync(path, 'utf8')) as JsonValue, path.slice(REPO.length + 1));
const manifestOf = (p: Pack): JsonObject => readJson(join(p.dir, 'pack.json'));

export function targetOf(p: Pack, alias: Alias): string {
  const target = obj(obj(manifestOf(p)['aliases'], `${packAt(p)}: aliases`)[alias], `${packAt(p)}: aliases.${alias}`)['target'];
  expect(typeof target, `${packAt(p)} names ${alias}'s recipe in aliases.${alias}.target`).toBe('string');
  return target as string;
}

export function recipeOf(p: Pack, alias: Alias): JsonObject {
  const file = obj(manifestOf(p)['recipes'], `${packAt(p)}: recipes`)[targetOf(p, alias)];
  expect(typeof file, `${packAt(p)} lists ${targetOf(p, alias)}'s file in recipes`).toBe('string');
  return readJson(join(p.dir, file as string));
}

export interface Word { id: string; alias: Alias; params: JsonObject }
const LOCATION = [0, 0, 150];
export const pointWord = (id: string, extra: JsonObject = {}): Word =>
  ({ id, alias: 'PointLight', params: { Location: LOCATION, Intensity: 800, IntensityUnits: 'Lumens', ...extra } });
export const spotWord = (id: string, extra: JsonObject = {}): Word =>
  ({ id, alias: 'SpotLight', params: { Location: LOCATION, Intensity: 100, IntensityUnits: 'Lumens', OuterConeAngle: 60, InnerConeAngle: 0, ...extra } });

export interface Case { word: Word; range: number; power: number }
export const CASES: readonly Case[] = [
  { word: pointWord('point_600', { [WORD]: 600 }), range: 6, power: 800 },
  { word: pointWord('point_omitted'), range: 10, power: 800 },
  { word: spotWord('spot_600', { [WORD]: 600 }), range: 6, power: 400 },
  { word: spotWord('spot_omitted'), range: 10, power: 400 },
];
export const EXPLICIT: readonly Word[] = CASES.filter((c) => c.word.params[WORD] !== undefined).map((c) => c.word);

export interface Refused { word: Word; input: string }
export const REFUSED: readonly Refused[] = [
  { word: pointWord('point_negative', { [WORD]: -600 }), input: WORD },
  { word: spotWord('spot_negative', { [WORD]: -600 }), input: WORD },
  { word: pointWord('point_not_inverse_square', { [INVERSE_SQUARE]: false }), input: INVERSE_SQUARE },
  { word: spotWord('spot_not_inverse_square', { [INVERSE_SQUARE]: false }), input: INVERSE_SQUARE },
];
export const PINNED_FIRST: readonly Word[] = [pointWord('first_point'), spotWord('first_spot')];

export const writes = (w: Word): string => (w.params[WORD] === undefined ? `${WORD} omitted` : `${WORD} ${JSON.stringify(w.params[WORD])} cm`);

export interface Doc { title: string; pack: Pack; words: readonly Word[] }
export interface PackRow { state: string; issues: JsonObject[] }
export interface Shown { replies: JsonObject[]; row: PackRow | undefined }

const docId = (i: number): string => `01JB5528D${String(i + 1).padStart(17, '0')}`;

export function freshDir(dir: string, name: string): string {
  const at = join(dir, name);
  mkdirSync(at);
  return at;
}

export function showDocs(bin: string, evidence: string, installed: readonly Pack[], docs: readonly Doc[], planted?: Twin): Shown {
  const ids = docs.map((_, i) => docId(i));
  const calls = docs.map((d, i) => {
    const items: Record<string, JsonObject> = {};
    for (const w of d.words) items[w.id] = { kind: targetOf(d.pack, w.alias), params: w.params };
    return show(ids[i]!, sceneDoc(d.title, items, [d.pack]));
  });
  const sc = scenario(evidence, ids, [...calls, { call: 'packs' }], installed);
  if (planted) sc['planted'] = planted;
  const all = runShow(bin, sc);
  const under = installed[installed.length - 1]!;
  const rows = arr(all[all.length - 1]!['packs'], 'packs: packs').map((r, i) => obj(r, `packs[${i}]`));
  const row = rows.find((r) => r['pack'] === under.id && r['version'] === under.version);
  return {
    replies: all.slice(0, -1),
    row: row && { state: String(row['state']), issues: arr(row['issues'] ?? [], 'packs: issues').map((v, i) => obj(v, `packs: issues[${i}]`)) },
  };
}

export function refusedAtInstall(bin: string, dir: string, next: Pack, row: PackRow | undefined, twin: Twin): boolean {
  expect(row, `the packs reply holds a row for ${packAt(next)} under the planted ${twin}`).toBeDefined();
  expect(['installed', 'refused'], `${packAt(next)} under the planted ${twin} is installed or refused, not ${row!.state}`).toContain(row!.state);
  if (row!.state === 'installed') return false;
  const named = row!.issues.some((i) => isObject(i['actual']) && i['actual']['part'] === 'field.effect' && i['actual']['field'] === WORD);
  expect(named, `the planted ${twin} is refused at install by the pack check with a field.effect issue naming ${WORD}; its issues were ${shown(row!.issues)}`).toBe(true);
  const shipped = showDocs(bin, freshDir(dir, 'shipped'), [next], []);
  expect(shipped.row?.state, `${packAt(next)} as shipped installs, so the twin's refusal is the plant's: its issues were ${shown(shipped.row?.issues ?? [])}`).toBe('installed');
  return true;
}

export const radiusOf = (d: Derived): number => {
  const r = paramOf(d, 'radius');
  return typeof r === 'number' ? r : OWN_RADIUS;
};

export function caseProblems(reply: JsonObject, c: Case): string[] {
  const kind = KIND[c.word.alias];
  const { found, problem } = oneOfKind(reply, c.word.id, kind);
  if (!found) return [`${problem!} (${writes(c.word)})`];
  const out: string[] = [];
  const range = paramOf(found, 'range');
  if (typeof range !== 'number') {
    out.push(`${c.word.id}: ${writes(c.word)}: its ${kind} names no range, so it takes our automatic range (${autoRange(c.power, EV_TODAY).toFixed(2)} m at EV100 ${EV_TODAY.toFixed(2)}), not ${c.range} m`);
  } else if (!(Math.abs(range - c.range) <= TOLERANCE)) {
    out.push(`${c.word.id}: ${writes(c.word)}: its ${kind} has range ${range} m, not ${c.range} m`);
  }
  const radius = radiusOf(found);
  if (!(Math.abs(radius - OWN_RADIUS) <= TOLERANCE)) {
    out.push(`${c.word.id}: ${writes(c.word)}: its ${kind}'s emitting radius is ${radius} m, not the light's own ${OWN_RADIUS} m`);
  }
  const power = paramOf(found, 'power');
  if (typeof power !== 'number' || !(Math.abs(power - c.power) <= 1e-9 * c.power)) {
    out.push(`${c.word.id}: ${writes(c.word)}: its ${kind} has power ${String(power)} lm, not ${c.power} lm`);
  }
  return out;
}

export function recordRanges(label: string, reply: JsonObject, words: readonly Word[]): void {
  for (const w of words) {
    const { found } = oneOfKind(reply, w.id, KIND[w.alias]);
    if (!found) { console.log(`${label}: ${w.id} (${writes(w)}): no ${KIND[w.alias]}`); continue; }
    const range = paramOf(found, 'range');
    console.log(`${label}: ${w.id} (${writes(w)}): ${found.kind} range ${typeof range === 'number' ? `${range} m` : 'automatic'}, radius ${radiusOf(found)} m, power ${String(paramOf(found, 'power'))} lm`);
  }
}

export function blocked(reason: string): never {
  expect.fail(`BLOCKED: ${reason}; this is not a pass`);
}

export function onReferenceMac(): void {
  requireMetal();
  const read = obj(lane('const f = b.fingerprint(); return { model: f.model, chip: f.chip, memoryBytes: f.memoryBytes, references: b.references };'), 'the machine and the lane\'s reference Macs');
  const references = arr(read['references'], 'the lane\'s reference Macs').map((r, i) => obj(r, `references[${i}]`));
  const hit = references.some((r) => r['model'] === read['model'] && r['chip'] === read['chip'] && r['memoryBytes'] === read['memoryBytes']);
  if (!hit) inconclusive(`the receivers' readings count on a reference Mac (${references.map((r) => String(r['name'])).join(', ')}); this is ${String(read['model'])}, ${String(read['chip'])}, ${String(read['memoryBytes'])} bytes`);
}

export const EXPOSURES: readonly number[] = [EV_TODAY, EV_TODAY + 1];
export const NEAR = 3;
export const FAR = 6;
const VIEW: Size = [320, 180];
const SIDE = 1;
const SLAB = 0.02;
const READ = 1;

export interface Lamp { id: string; light: JsonObject; pos: V3; rot: V3; axis: V3 }

const turned = ([x, y, z]: V3, [rx, ry, rz]: V3): V3 => {
  const [a, b, c] = [rad(rx), rad(ry), rad(rz)];
  const y1 = y * Math.cos(a) - z * Math.sin(a);
  const z1 = y * Math.sin(a) + z * Math.cos(a);
  const x2 = x * Math.cos(b) + z1 * Math.sin(b);
  const z2 = -x * Math.sin(b) + z1 * Math.cos(b);
  return [x2 * Math.cos(c) - y1 * Math.sin(c), x2 * Math.sin(c) + y1 * Math.cos(c), z2];
};
const along = (p: V3, axis: V3, d: number): V3 => [p[0] + axis[0] * d, p[1] + axis[1] * d, p[2] + axis[2] * d];
const triple = (v: JsonValue | undefined): V3 => (Array.isArray(v) && v.length === 3 && v.every((n) => typeof n === 'number') ? (v as V3) : [0, 0, 0]);

export function lampsOf(reply: JsonObject, words: readonly Word[]): Lamp[] {
  return words.map((w) => {
    const { found, problem } = oneOfKind(reply, w.id, KIND[w.alias]);
    if (!found) blocked(`${problem!} (${writes(w)}), so there is no light to observe`);
    const at: JsonObject = isObject(found.item['at']) ? found.item['at'] : {};
    const light: JsonObject = { kind: found.kind, params: found.item['params'] ?? {} };
    if (found.item['at'] !== undefined) light['at'] = found.item['at'];
    const rot = triple(at['rot']);
    return { id: w.id, light, pos: triple(at['pos']), rot, axis: turned([0, 0, -1], rot) };
  });
}

const viewOf = (l: Lamp): Pinhole => ({ position: l.pos, target: along(l.pos, l.axis, 1), fov: 90, size: VIEW, near: 0.05 });
const receiverId = (l: Lamp, d: number): string => `${l.id}_receiver_${d}m`;
const receiver = (l: Lamp, d: number): JsonObject =>
  ({ kind: 'mark.box@1', params: { size: [SIDE, SIDE, SLAB] }, at: { pos: along(l.pos, l.axis, d + SLAB / 2), rot: l.rot }, material: 'white' });

export interface Reading { lamp: string; distance: number; ev: number; value: number }

export function readReceivers(gpu: string, dir: string, lamps: readonly Lamp[]): Reading[] {
  const out = freshDir(dir, 'gpu');
  const docs = lamps.flatMap((l) => [NEAR, FAR].map((d) => ({
    l, d,
    doc: writeJson(out, receiverId(l, d), sessionDoc(receiverId(l, d), VIEW, 'work_product', { cam: cameraOf(viewOf(l)), sky: DARK_SKY, white: matte(1), lamp: l.light, [receiverId(l, d)]: receiver(l, d) })),
  })));
  const calls = EXPOSURES.flatMap((ev) => docs.map((doc) => ({ ...doc, ev })));
  const replies = runGpu(gpu, out, calls.map((c) => view3dCall({ doc: c.doc, look: look('none', c.ev), size: VIEW, targets: ['linear', 'ids'] })));
  return calls.map((c, i) => {
    const what = `${c.l.id}'s receiver at ${c.d} m at EV100 ${c.ev.toFixed(2)}`;
    const f = frameAt(framesOf(out, replies[i]!, VIEW, what), 0, what);
    if (!f.linear || !f.ids) blocked(`${what}: the frame holds no linear or object-ID target, so no light is observed`);
    const [px, py] = project(viewOf(c.l), along(c.l.pos, c.l.axis, c.d));
    const [x, y] = [Math.floor(px), Math.floor(py)];
    if (!within(f.ids, receiverId(c.l, c.d), x, y, READ)) {
      blocked(`${what}: the pixels about (${x}, ${y}), where the light's axis meets the receiver, show ${String(f.ids.at(x, y))}, not ${receiverId(c.l, c.d)}, so no light is observed there`);
    }
    let sum = 0;
    let n = 0;
    for (let dy = -READ; dy <= READ; dy++) for (let dx = -READ; dx <= READ; dx++) {
      const p = f.linear.at(x + dx, y + dy);
      sum += (p[0] + p[1] + p[2]) / 3;
      n++;
    }
    const reading = { lamp: c.l.id, distance: c.d, ev: c.ev, value: sum / n };
    console.log(`${what}: linear ${reading.value.toExponential(4)}`);
    return reading;
  });
}

export function exposureProblems(readings: readonly Reading[]): string[] {
  return readings.flatMap((r) => {
    const at = `${r.lamp} at ${r.distance} m at EV100 ${r.ev.toFixed(2)}`;
    if (r.distance === FAR && !(Math.abs(r.value) <= ZERO)) return [`${at}: the white receiver reads ${r.value.toExponential(3)} from the light, not zero`];
    if (r.distance === NEAR && !(r.value > ZERO)) return [`${at}: the white receiver on the light's axis reads ${r.value.toExponential(3)}, no positive direct contribution`];
    return [];
  });
}

const CUTOFF = /\bcut ?off\b|\bzero\b/i;
const DEFAULT = /\b1,?000 ?cm\b|\b10 ?m\b/;
const RANGE = /\brange\b/i;
const PROMISE = /(identical|\bsame\b|\bexact|\bmatch)[^.;]{0,60}(fall-?off|curve)|(fall-?off|curve)[^.;]{0,60}(identical|\bsame\b|\bexact|\bmatch)/i;
const NEGATED = /\bnot\b|n't\b|\bnever\b|\bno\b|\bdiffer/i;

export function docProblems(p: Pack, alias: Alias): string[] {
  const recipe = recipeOf(p, alias);
  const where = `${alias} (${packAt(p)}'s ${targetOf(p, alias)})`;
  const input = isObject(recipe['inputs']) ? recipe['inputs'][WORD] : undefined;
  if (!isObject(input)) return [`${where}: the recipe takes no ${WORD} input`];
  const text = `${String(recipe['description'] ?? '')} ${String(input['about'] ?? '')}`;
  const out: string[] = [];
  if (!RANGE.test(text)) out.push(`${where}: its description and ${WORD}'s about don't say the distance becomes our range: ${JSON.stringify(text)}`);
  if (!CUTOFF.test(text)) out.push(`${where}: its description and ${WORD}'s about don't explain the cutoff (no "cutoff", "cut off" or "zero"): ${JSON.stringify(text)}`);
  if (!DEFAULT.test(text)) out.push(`${where}: its description and ${WORD}'s about don't give the default, 1000 cm or 10 m: ${JSON.stringify(text)}`);
  for (const sentence of text.split(/[.;!?](?:\s|$)/)) {
    if (PROMISE.test(sentence) && !NEGATED.test(sentence)) out.push(`${where}: "${sentence.trim()}" promises an identical falloff curve`);
  }
  return out;
}
