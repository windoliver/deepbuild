// What a #4756 bake reply holds, hashed part by part. Shared by the tests and by record.mjs, which records
// fixtures/base-2d.json on the merge base; it takes no test framework, so node runs it as it is.

export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };
const isObject = (v: JsonValue | undefined): v is JsonObject => typeof v === 'object' && v !== null && !Array.isArray(v);

import { createHash } from 'node:crypto';

/** Canonical JSON: keys sorted, -0 kept apart from 0, so two answers are equal exactly when their bytes are. */
export function canonical(v: JsonValue | undefined): string {
  const walk = (x: JsonValue | undefined): string => {
    if (x === undefined) return 'undefined';
    if (typeof x === 'number') return Object.is(x, -0) ? '-0' : JSON.stringify(x);
    if (Array.isArray(x)) return `[${x.map(walk).join(',')}]`;
    if (isObject(x)) return `{${Object.keys(x).sort().map((k) => `${JSON.stringify(k)}:${walk(x[k])}`).join(',')}}`;
    return JSON.stringify(x);
  };
  return walk(v);
}
export const sha = (v: JsonValue | undefined): string => createHash('sha256').update(canonical(v)).digest('hex');

/** The parts of a bake reply criterion 1 holds: each by name, hashed, with a count. */
export const PARTS = ['step_hashes', 'occurrences', 'occurrences_hash', 'bodies', 'key', 'ring', 'checkpoints'] as const;
export interface Recorded { steps: number; parts: Record<string, { sha256: string; count: number }>; kinds: Record<string, number>; hit_tags: string[] }
export interface Fixture { world_sha256: string; recorded_on: string; answers: Recorded }

/** What a bake reply holds, hashed part by part: the same function records the fixture and judges a run. */
export function answersOf(reply: JsonObject, what: string): Recorded {
  if (reply['ok'] !== true) throw Error(`${what}: the bake didn't run: ${JSON.stringify(reply).slice(0, 1500)}`);
  const parts: Recorded['parts'] = {};
  for (const name of PARTS) {
    const v = reply[name];
    if (v === undefined) throw Error(`${what}: the bake reply holds no ${name}`);
    parts[name] = { sha256: sha(v), count: Array.isArray(v) ? v.length : isObject(v) ? Object.keys(v).length : 1 };
  }
  const kinds: Record<string, number> = {};
  const tags = new Set<string>();
  const rows = reply['occurrences'];
  if (!Array.isArray(rows)) throw Error(`${what}: occurrences is not a list`);
  for (const row of rows) {
    if (!isObject(row)) throw Error(`${what}: an occurrence row is not an object`);
    const kind = String(row['kind']);
    kinds[kind] = (kinds[kind] ?? 0) + 1;
    const t = isObject(row['payload']) ? row['payload']['tags'] : row['tags'];
    if (Array.isArray(t)) for (const x of t) tags.add(String(x));
  }
  const hashes = reply['step_hashes'];
  return { steps: Array.isArray(hashes) ? hashes.length - 1 : -1, parts, kinds: Object.fromEntries(Object.entries(kinds).sort()), hit_tags: [...tags].sort() };
}
