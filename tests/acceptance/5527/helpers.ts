import { existsSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import {
  REPO, derivedOf, isObject, oneOfKind, paramOf, runShow, scenario, sceneDoc, show, shown,
  type Derived, type JsonObject, type JsonValue, type Pack,
} from '../433/helpers.ts';
import { type Source, type Spot } from './reference.ts';

export type { JsonObject };

export const AC = {
  1: 'AC1 #5527.f02db59e',
  2: 'AC2 #5527.8892f104',
  3: 'AC3 #5527.0d2cacd0',
} as const;

export const SLOW = 3_600_000;

const lightsCm = (version: string): Pack => ({ id: 'deepbuild/lights_cm', version, dir: join(REPO, 'packs', `lights_cm-${version}`) });
export const PACK_NEXT: Pack = lightsCm('1.2.0');
export const PACKS_PINNED: readonly Pack[] = [lightsCm('1.0.0'), lightsCm('1.1.0')];
export const SPOT_RECIPE = 'lights_cm.spot_light@1';
export type ShowPlanted = 'spot_inner_shrunk' | 'spot_power_raw_outer';
export const UNMAPPED_UNIT = 'Unitless';

export const SPOT_KIND = 'light.spot@1';
export const TOLERANCE = { deg: 0.0001, lm: 0.02 } as const;

export interface Case { id: string; source: Source; stated: Spot }

const lumens = (inner: number, outer: number): Source => ({ Intensity: 100, IntensityUnits: 'Lumens', InnerConeAngle: inner, OuterConeAngle: outer });
const candela = (inner: number, outer: number): Source => ({ Intensity: 10, IntensityUnits: 'Candelas', InnerConeAngle: inner, OuterConeAngle: outer });

export const AC1_CASES: Case[] = [
  { id: 'lm_40_20', source: lumens(40, 20), stated: { inner: 40, outer: 40.057296, power: 852.52 } },
  { id: 'lm_40_40', source: lumens(40, 40), stated: { inner: 40, outer: 40.057296, power: 852.52 } },
];

export const AC2_CASES: Case[] = [
  { id: 'lm_10_60', source: lumens(10, 60), stated: { inner: 10, outer: 60, power: 400 } },
  { id: 'cd_40_20', source: candela(40, 20), stated: { inner: 40, outer: 40.057296, power: 40 * Math.PI } },
  { id: 'cd_10_60', source: candela(10, 60), stated: { inner: 10, outer: 60, power: 40 * Math.PI } },
];

export const pinnedCase = (pack: Pack): Case =>
  ({ id: `lm_40_20_at_${pack.version.replaceAll('.', '_')}`, source: lumens(40, 20), stated: { inner: 20, outer: 20, power: 3316.34 } });

export const UNMAPPED_ID = 'unit_unmapped';
export const UNMAPPED_SOURCE: Source = { ...lumens(40, 20), IntensityUnits: UNMAPPED_UNIT };

const FIELDS = ['inner', 'outer', 'power'] as const;
const unitOf = (k: (typeof FIELDS)[number]): string => (k === 'power' ? ' lm' : '°');
const toleranceOf = (k: (typeof FIELDS)[number]): number => (k === 'power' ? TOLERANCE.lm : TOLERANCE.deg);
const written = (s: Source): string => `${s.Intensity} ${s.IntensityUnits}, InnerConeAngle ${s.InnerConeAngle}°, OuterConeAngle ${s.OuterConeAngle}°`;

export function referenceDisagreements(cases: readonly Case[], rule: (s: Source) => Spot): string[] {
  return cases.flatMap((c) => FIELDS.flatMap((k) => {
    const derived = rule(c.source)[k];
    return Math.abs(derived - c.stated[k]) <= toleranceOf(k) ? [] : [`${c.id} ${k}: the cone's solid angle gives ${derived}${unitOf(k)}, the issue states ${c.stated[k]}${unitOf(k)}`];
  }));
}

export function blockWithoutPack(pack: Pack): void {
  if (!existsSync(join(pack.dir, 'pack.json'))) {
    throw Error(`BLOCKED: ${pack.id}@${pack.version} has no ${relative(REPO, join(pack.dir, 'pack.json'))}, so no spot expands; this is not a pass`);
  }
}

export interface Doc { title: string; pack: Pack; items: Record<string, Source> }

export function showDocs(bin: () => string, evidence: string, docs: readonly Doc[], planted?: ShowPlanted): JsonObject[] {
  docs.forEach((d) => blockWithoutPack(d.pack));
  const ids = docs.map((_, i) => `01JB5527D${String(i + 1).padStart(17, '0')}`);
  const calls = docs.map((d, i) => {
    const items: Record<string, JsonObject> = {};
    for (const [id, source] of Object.entries(d.items)) items[id] = { kind: SPOT_RECIPE, params: { ...source } };
    return show(ids[i]!, sceneDoc(d.title, items, [d.pack]));
  });
  const packs = [...new Map(docs.map((d) => [`${d.pack.id}@${d.pack.version}`, d.pack])).values()];
  const sc = scenario(evidence, ids, calls, packs);
  if (planted) sc['planted'] = planted;
  return runShow(bin(), sc);
}

export const itemsOf = (cases: readonly Case[]): Record<string, Source> => Object.fromEntries(cases.map((c) => [c.id, c.source]));

export function spotsOrBlock(reply: JsonObject, cases: readonly Case[]): Map<string, Derived> {
  const missing = cases.filter((c) => derivedOf(reply, c.id).length === 0);
  if (missing.length > 0) {
    throw Error(`BLOCKED: no expansion of ${missing.map((c) => `${c.id} (${written(c.source)})`).join(', ')} to read; the revision is ${String(reply['outcome'])}, its issues ${shown(reply['issues'] ?? [])} and notices ${shown(reply['notices'] ?? [])}; this is not a pass`);
  }
  const out = new Map<string, Derived>();
  for (const c of cases) {
    const { found } = oneOfKind(reply, c.id, SPOT_KIND);
    if (found) out.set(c.id, found);
  }
  return out;
}

export function spotProblems(reply: JsonObject, cases: readonly Case[], rule: (s: Source) => Spot): string[] {
  const spots = spotsOrBlock(reply, cases);
  return cases.flatMap((c) => {
    const spot = spots.get(c.id);
    if (!spot) return [`${c.id} kind: ${oneOfKind(reply, c.id, SPOT_KIND).problem!} (${written(c.source)})`];
    const want = rule(c.source);
    return FIELDS.flatMap((k) => {
      const got: JsonValue | undefined = paramOf(spot, k);
      if (typeof got !== 'number') return [`${c.id} ${k}: the expanded spot names no number (${shown(got)}), not ${want[k]}${unitOf(k)} (${written(c.source)})`];
      return Math.abs(got - want[k]) <= toleranceOf(k) ? [] : [`${c.id} ${k}: the expanded spot has ${got}${unitOf(k)}, not ${want[k]}${unitOf(k)} within ${toleranceOf(k)}${unitOf(k)} (${written(c.source)})`];
    });
  });
}

export const problemsBesides = (problems: readonly string[], field: string): string[] => problems.filter((p) => !new RegExp(`^\\S+ ${field}:`).test(p));

export function spotStatement(pack: Pack): string {
  blockWithoutPack(pack);
  const manifest = JSON.parse(readFileSync(join(pack.dir, 'pack.json'), 'utf8')) as JsonValue;
  const file = isObject(manifest) && isObject(manifest['recipes']) ? manifest['recipes'][SPOT_RECIPE] : undefined;
  if (typeof file !== 'string') throw Error(`BLOCKED: ${pack.id}@${pack.version}'s pack.json lists no ${SPOT_RECIPE} recipe file; this is not a pass`);
  const recipe = JSON.parse(readFileSync(join(pack.dir, file), 'utf8')) as JsonValue;
  if (!isObject(recipe)) return '';
  const inputs = isObject(recipe['inputs']) ? Object.values(recipe['inputs']) : [];
  return [recipe['description'], ...inputs.map((i) => (isObject(i) ? i['about'] : undefined))].filter((t): t is string => typeof t === 'string').join('\n');
}

export const STATEMENT_WORDS = ['InnerConeAngle', 'OuterConeAngle', '0.001'] as const;

export const statementProblems = (statement: string): string[] =>
  STATEMENT_WORDS.filter((w) => !statement.includes(w)).map((w) => `the spot recipe's description and input notes don't name ${w}: ${JSON.stringify(statement.slice(0, 800))}`);
