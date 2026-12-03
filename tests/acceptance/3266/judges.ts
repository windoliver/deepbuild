import { createHash } from 'node:crypto';

export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };

export const KIND = 'film.motion';
export const MISSED = 'film.motion_missed';
export const FLICKS = 705_600_000;

export const isObject = (v: JsonValue | undefined): v is JsonObject => typeof v === 'object' && v !== null && !Array.isArray(v);
export const brief = (v: JsonValue | undefined, n = 1200): string => (JSON.stringify(v) ?? 'undefined').slice(0, n);
export function canon(v: JsonValue | undefined): string {
  if (v === undefined) return 'undefined';
  if (Array.isArray(v)) return `[${v.map(canon).join(',')}]`;
  if (isObject(v)) return `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${canon(v[k])}`).join(',')}}`;
  return JSON.stringify(v);
}
export const sha256 = (s: string): string => createHash('sha256').update(s).digest('hex');
const list = (o: JsonObject, k: string): JsonObject[] => (Array.isArray(o[k]) ? (o[k] as JsonValue[]).filter(isObject) : []);
const strings = (v: JsonValue | undefined): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);

export interface Row { result: string; results: JsonObject[]; issues: JsonObject[]; raw: JsonObject }

export function rowOf(verdict: JsonObject, req: string): Row | null {
  const raw = list(verdict, 'requirements').find((r) => r['id'] === req);
  if (!raw) return null;
  return { result: String(raw['result']), results: list(raw, 'results'), issues: list(raw, 'issues'), raw };
}
const NO_ROW = 'the verdict has no row for its requirement';

export function numbersIn(v: JsonValue | undefined): number[] {
  if (typeof v === 'number') return Number.isFinite(v) ? [v] : [];
  if (typeof v === 'string') {
    const m = /^(-?\d+(?:\.\d+)?)(s|ms)$/.exec(v.trim());
    return m ? [m[2] === 'ms' ? Number(m[1]) / 1000 : Number(m[1])] : [];
  }
  if (Array.isArray(v)) return v.flatMap(numbersIn);
  if (isObject(v)) return Object.values(v).flatMap(numbersIn);
  return [];
}
export function wordsIn(v: JsonValue | undefined): string[] {
  if (typeof v === 'string') return [v];
  if (Array.isArray(v)) return v.flatMap(wordsIn);
  if (isObject(v)) return [...Object.keys(v), ...Object.values(v).flatMap(wordsIn)];
  return [];
}
export function byOf(v: JsonValue | undefined): number | null {
  if (Array.isArray(v)) {
    for (const x of v) { const b = byOf(x); if (b !== null) return b; }
    return null;
  }
  if (!isObject(v)) return null;
  if (typeof v['by'] === 'number' && Number.isFinite(v['by'])) return v['by'];
  for (const x of Object.values(v)) { const b = byOf(x); if (b !== null) return b; }
  return null;
}

export interface Near { any: number[]; within: number; what: string }
export const seconds = (s: number, what: string): Near => ({ any: [s, s * FLICKS], within: 1e-6, what });
export const amount = (x: number, what: string, within = 1e-6): Near => ({ any: [x], within, what });
const names = (v: JsonValue | undefined, n: Near): boolean => numbersIn(v).some((x) => n.any.some((y) => Math.abs(x - y) <= n.within));

export function heldFailures(row: Row | null, readings: number, what: string): string[] {
  if (!row) return [`${what}: ${NO_ROW}`];
  const out: string[] = [];
  if (row.result !== 'PASS') out.push(`${what}: the requirement reads ${row.result}, not PASS: ${brief(row.raw)}`);
  if (row.results.length !== readings) out.push(`${what}: the row has ${row.results.length} results, not ${readings}: ${brief(row.raw['results'] ?? null)}`);
  row.results.forEach((r, k) => { if (r['held'] !== true) out.push(`${what}: reading ${k} is not held: ${brief(r)}`); });
  const missed = row.issues.filter((i) => i['code'] === MISSED);
  if (missed.length > 0) out.push(`${what}: ${MISSED} on a row that should hold: ${brief(missed)}`);
  return out;
}

export interface Missed { ids: string[]; words: string[]; numbers: Near[] }
export function missedFailures(row: Row | null, want: Missed, what: string): string[] {
  if (!row) return [`${what}: ${NO_ROW}`];
  const out: string[] = [];
  if (row.result !== 'FAIL') out.push(`${what}: the requirement reads ${row.result}, not FAIL: ${brief(row.raw)}`);
  const missed = row.issues.filter((i) => i['code'] === MISSED);
  if (missed.length === 0) return [...out, `${what}: no ${MISSED} issue: ${brief(row.raw['issues'] ?? null)}`];
  const fits = missed.filter((i) => {
    const ids = strings(i['ids']);
    const words = wordsIn(i['actual']);
    return want.ids.every((id) => ids.includes(id)) && want.words.every((w) => words.includes(w)) && want.numbers.every((n) => names(i['actual'], n));
  });
  if (fits.length === 0) {
    const asked = [...want.ids.map((id) => `ids holding ${id}`), ...want.words.map((w) => `actual naming ${w}`), ...want.numbers.map((n) => `actual naming ${n.what}`)];
    out.push(`${what}: no ${MISSED} has ${asked.join(', ')}: ${brief(missed)}`);
  }
  return out;
}

export function resultsHash(row: Row | null): string | null {
  return row ? sha256(canon(row.raw['results'])) : null;
}

export function thereAndBackFailures(row: Row | null, peak: number, dir: string, what: string): string[] {
  if (!row) return [`${what}: ${NO_ROW}`];
  const out: string[] = [];
  if (row.result !== 'FAIL') out.push(`${what}: moves ${dir} reads ${row.result}, not FAIL: ${brief(row.raw)}`);
  const r = row.results[0];
  if (row.results.length !== 1 || !r) return [...out, `${what}: the row has ${row.results.length} results, not 1: ${brief(row.raw['results'] ?? null)}`];
  if (r['held'] !== false) out.push(`${what}: moves ${dir} is not read as missed: ${brief(r)}`);
  const net = byOf(r['actual']);
  if (net === null || Math.abs(net) > 1e-6) out.push(`${what}: the net move is not 0 within 1e-6, actual ${brief(r['actual'] ?? null)}`);
  const top = byOf(r['peak']);
  if (top === null || Math.abs(top - peak) > 1e-6) out.push(`${what}: the peak is not ${peak} within 1e-6, peak ${brief(r['peak'] ?? null)}`);
  if (!wordsIn(r['peak']).includes(dir)) out.push(`${what}: the peak doesn't name ${dir}: ${brief(r['peak'] ?? null)}`);
  if (!row.issues.some((i) => i['code'] === MISSED)) out.push(`${what}: no ${MISSED} issue: ${brief(row.raw['issues'] ?? null)}`);
  return out;
}

export function timingOf(row: Row | null, key: string): number | null {
  const t = row?.raw['timing'];
  const v = isObject(t) ? t[key] : undefined;
  return typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : null;
}
