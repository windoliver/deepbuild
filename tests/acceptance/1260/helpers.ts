import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect } from 'vitest';
import {
  REPO, claimOf, isObject, none, presented, run, scenarioOf, show, stillShown, verdict, type JsonObject, type JsonValue,
} from '../1219/helpers.ts';
import { CHECK, PASSES, claimId, landscapeSheet, planSheet, reqId, sha256 } from './sheets.ts';

export * from './sheets.ts';
export { REPO, isObject, none };
export { inconclusive, useBins, useFolders } from '../1219/helpers.ts';
export type { JsonObject, JsonValue };

export const AC = {
  ac1: '#1260.1bd74754',
  ac2: '#1260.92cbcb76',
  ac3: '#1260.77684787',
  ac4: '#1260.e4f78935',
  ac5: '#1260.ddec0905',
  ac6: '#1260.0a03e8ff',
  ac7: '#1260.eec801e4',
} as const;

export const PLANTED = {
  scaleOff: 'plan_read_scale_5pct_off',
  doorAlong: 'door_built_0_40_along',
  inferredDocumented: 'plan_read_marks_inferred_documented',
} as const;

export function putEvidence(evidence: string, bytes: Buffer): string {
  const h = sha256(bytes);
  mkdirSync(join(evidence, h.slice(0, 2)), { recursive: true });
  writeFileSync(join(evidence, h.slice(0, 2), h.slice(2)), bytes);
  return h;
}

export interface Row { result: string; issues: JsonObject[]; blocked: JsonObject[]; results: JsonObject[]; raw: JsonObject }
export interface Judged { doc: string; document: JsonObject; check: JsonObject; right?: boolean }
const list = (v: JsonValue | undefined): JsonObject[] => (Array.isArray(v) ? v.filter(isObject) : []);
export const brief = (v: JsonValue | undefined, n = 2500): string => (JSON.stringify(v) ?? 'undefined').slice(0, n);

export function judge(bin: string, evidence: string, judged: readonly Judged[], planted?: string): Row[] {
  for (const s of [planSheet(), landscapeSheet()]) putEvidence(evidence, s.png);
  const claims: JsonObject = {};
  judged.forEach((j, n) => { claims[claimId(n)] = claimOf(j.doc, [[reqId(n), j.check]]); });
  const calls = [...judged.map((j) => show(j.doc, j.document)), ...judged.map((_, n) => verdict(claimId(n)))];
  const replies = run(bin, scenarioOf(evidence, judged.map((j) => j.doc), claims, calls, planted));
  judged.forEach((j, n) => (j.right ? presented : stillShown)(replies[n]!, `the fixture ${String(j.document['title'])} (${j.doc})`));
  return judged.map((_, n) => {
    const raw = list(replies[judged.length + n]!['requirements']).find((r) => r['id'] === reqId(n)) ?? {};
    return { result: String(raw['result'] ?? 'missing'), issues: list(raw['issues']), blocked: list(raw['blocked']), results: list(raw['results']), raw };
  });
}

export function resultOf(row: Row, pass: (typeof PASSES)[number]): JsonObject {
  const found = row.results.find((r) => r['pass'] === pass);
  expect(found, `the ${CHECK} row has a result for the ${pass} pass: ${row.result} ${brief(row.raw)}`).toBeDefined();
  return found!;
}
export const numberAt = (r: JsonObject, field: string): number => {
  const v = r[field];
  expect(typeof v === 'number' && Number.isFinite(v), `the ${String(r['pass'])} pass's ${field} is a number, got ${brief(v, 300)}`).toBe(true);
  return v as number;
};
export function fitOf(r: JsonObject): number {
  const v = r['offset'];
  expect(Array.isArray(v) && v.length === 2 && v.every((x) => typeof x === 'number'), `the ${String(r['pass'])} pass's offset is [m, m], got ${brief(v, 300)}`).toBe(true);
  return Math.hypot(...(v as [number, number]));
}
export interface Worst { item: string; distance: number }
export const worstOf = (r: JsonObject): Worst[] =>
  list(r['worst']).filter((w) => typeof w['item'] === 'string' && typeof w['distance'] === 'number').map((w) => ({ item: w['item'] as string, distance: w['distance'] as number }));
export const farthest = (r: JsonObject): Worst | undefined => worstOf(r).reduce<Worst | undefined>((m, w) => (m && m.distance >= w.distance ? m : w), undefined);

const strings = (v: JsonValue | undefined): string[] => (typeof v === 'string' ? [v] : Array.isArray(v) ? v.flatMap(strings) : isObject(v) ? Object.values(v).flatMap(strings) : []);
export function holds(entry: JsonObject, test: (s: string) => boolean): boolean {
  const { what: _what, fix: _fix, ...rest } = entry;
  return strings(rest).some(test);
}
export const isId = (id: string) => (s: string): boolean => s === id || s.startsWith(`${id}#`) || s.startsWith(`${id}/`);
export const isError = (issue: JsonObject): boolean => issue['severity'] === 'error';

export function failsNaming(row: Row, test: (s: string) => boolean, subject: string): string[] {
  return [
    ...(row.result === 'FAIL' ? [] : [`the ${CHECK} row is ${row.result}, not FAIL: ${brief(row.raw)}`]),
    ...(row.issues.some((i) => isError(i) && holds(i, test)) ? [] : [`no error on the ${CHECK} row names ${subject}: ${brief(row.issues)}`]),
  ];
}
export function refusedNaming(row: Row, test: (s: string) => boolean, subject: string): string[] {
  return [
    ...(['FAIL', 'INVALID'].includes(row.result) ? [] : [`the ${CHECK} row is ${row.result}, not refused (FAIL or INVALID): ${brief(row.raw)}`]),
    ...([...row.issues.filter(isError), ...row.blocked].some((i) => holds(i, test)) ? [] : [`no error or refusal on the ${CHECK} row names ${subject}: ${brief({ issues: row.issues, blocked: row.blocked })}`]),
  ];
}
export function passesFailures(row: Row): string[] {
  return [
    ...(row.result === 'PASS' ? [] : [`the ${CHECK} row is ${row.result}, not PASS: ${brief(row.raw)}`]),
    ...PASSES.flatMap((pass) => {
      const r = row.results.find((x) => x['pass'] === pass);
      return r === undefined ? [`the row has no result for the ${pass} pass`] : r['holds'] === true ? [] : [`the ${pass} pass doesn't hold: ${brief(r)}`];
    }),
  ];
}

export const TASTE = join(REPO, 'tests', 'acceptance', '1260', 'TASTE.json');
export const PICTURES = join(REPO, 'docs', 'evidence', '1260');
export function readTaste(): JsonObject | null {
  if (!existsSync(TASTE)) return null;
  let v: JsonValue;
  try { v = JSON.parse(readFileSync(TASTE, 'utf8')) as JsonValue; } catch (e) { return expect.fail(`TASTE.json is not JSON: ${(e as Error).message}`); }
  expect(isObject(v), 'TASTE.json is an object').toBe(true);
  return v as JsonObject;
}
export function evidenceBytes(evidence: string, sha: JsonValue | undefined, what: string): Buffer {
  expect(typeof sha === 'string' && /^[0-9a-f]{64}$/.test(sha), `${what} is a SHA-256, got ${brief(sha, 300)}`).toBe(true);
  const path = join(evidence, (sha as string).slice(0, 2), (sha as string).slice(2));
  expect(existsSync(path), `${what}: the evidence store holds ${sha as string}`).toBe(true);
  const bytes = readFileSync(path);
  expect(bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])), `${what} is a PNG`).toBe(true);
  return bytes;
}
