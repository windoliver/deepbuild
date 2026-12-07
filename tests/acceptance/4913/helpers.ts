import { expect } from 'vitest';
import { DOC, arr, binOf, isObject, obj, runShow, scenario, str, type JsonObject, type JsonValue } from '../537/helpers.ts';

export {
  REPO, TIMEOUT, binOf, framesOf, frameAt, obj, prebuild, requireMetal, runGpu, show, str, useTemp, writeJson, type JsonObject, type JsonValue,
} from '../537/helpers.ts';
export { barsOf, viewCall } from '../960/helpers.ts';

export const CRITERION = {
  1: '#4913.e5f978b6',
  2: '#4913.9b3dade4',
} as const;
export const AC = {
  1: `AC1 ${CRITERION[1]}`,
  2: `AC2 ${CRITERION[2]}`,
} as const;

export const BAR = 'mark.bar@1';

export function showCalls(evidence: string, calls: JsonObject[], what: string): JsonObject[] {
  return runShow(binOf('deep-show'), scenario(evidence, [DOC(1)], calls), what);
}

export interface FieldLine { name: string; unit: JsonValue; default: JsonValue; forms: string[]; type: JsonValue }
export function barFields(reply: JsonObject): Map<string, FieldLine> {
  const lines = arr(reply['lines'], `deep_kinds field ${BAR}: lines (${JSON.stringify(reply).slice(0, 600)})`);
  return new Map(lines.map((l, i) => {
    const o = obj(l, `deep_kinds field ${BAR}: lines[${i}]`);
    const forms = Array.isArray(o['forms']) ? o['forms'].map(String) : [];
    return [str(o['name'], `lines[${i}].name`), { name: String(o['name']), unit: o['unit'] ?? null, default: o['default'] ?? null, forms, type: o['type'] ?? null }];
  }));
}

export function barDescription(reply: JsonObject): string | null {
  const hits = Array.isArray(reply['hits']) ? reply['hits'] : Array.isArray(reply['results']) ? reply['results'] : [];
  const hit = hits.filter(isObject).find((h) => h['kind'] === 'entry' && h['name'] === BAR);
  return hit && typeof hit['title'] === 'string' ? hit['title'] : null;
}

export interface SpecFixture { document: JsonObject; item: string }
export function barSpecFixture(reply: JsonObject): SpecFixture {
  const rows = arr(reply['kinds'], 'the kinds call: kinds').filter(isObject);
  const row = rows.find((r) => r['kind'] === BAR);
  expect(row, `the kinds call lists ${BAR}`).toBeDefined();
  expect(row!['module'], `the kinds call gives ${BAR} as scene3d's`).toBe('scene3d');
  expect(isObject(row!['fixture']), `the kinds call gives ${BAR} a spec fixture: ${JSON.stringify(row!['fixture'])}`).toBe(true);
  const fixture = row!['fixture'] as JsonObject;
  return { document: obj(fixture['document'], `${BAR}'s spec fixture: document`), item: str(fixture['item'], `${BAR}'s spec fixture: item`) };
}

export function itemOf(document: JsonObject, id: string): JsonObject | null {
  const items = isObject(document['items']) ? document['items'] : {};
  const it = items[id];
  return isObject(it) ? it : null;
}
