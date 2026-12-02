export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };

export const KIND = 'document.changes';
export const CODE = 'document.changed_outside';
export const LISTS = ['changed', 'created', 'removed', 'unchanged'] as const;
export type ListName = (typeof LISTS)[number];
export type Lists = Record<ListName, string[]>;

export interface Outside { ids: string[]; path: string | null; fix: JsonObject[] | null; raw: JsonObject }
export interface Reading {
  result: string;
  lists: Lists | null;
  outside: Outside[];
  reasons: JsonObject[];
  checkMs: number | null;
  raw: JsonObject;
}

export const isObject = (v: JsonValue | undefined): v is JsonObject => typeof v === 'object' && v !== null && !Array.isArray(v);
export const brief = (v: JsonValue | undefined, n = 1200): string => (JSON.stringify(v) ?? 'undefined').slice(0, n);

export function byCodePoint(a: string, b: string): number {
  const [x, y] = [[...a], [...b]];
  for (let k = 0; k < Math.min(x.length, y.length); k++) {
    const d = x[k]!.codePointAt(0)! - y[k]!.codePointAt(0)!;
    if (d !== 0) return d;
  }
  return x.length - y.length;
}
const sorted = (ids: readonly string[]): string[] => [...ids].sort(byCodePoint);
const same = (a: readonly string[], b: readonly string[]): boolean => a.length === b.length && a.every((x, k) => x === b[k]);
const some = (ids: readonly string[]): string => (ids.length > 4 ? `${ids.slice(0, 4).join(', ')} and ${ids.length - 4} more` : ids.join(', '));

export const listsOf = (all: readonly string[], part: Partial<Lists>): Lists => {
  const taken = new Set(LISTS.flatMap((k) => (k === 'unchanged' ? [] : part[k] ?? [])));
  return {
    changed: sorted(part.changed ?? []), created: sorted(part.created ?? []), removed: sorted(part.removed ?? []),
    unchanged: sorted(part.unchanged ?? all.filter((id) => !taken.has(id))),
  };
};

const NO_READING = 'the verdict has no row for its requirement';

function listFailures(r: Reading, want: Lists, what: string): string[] {
  if (!r.lists) return [`${what}: the result lists no changed, created, removed and unchanged IDs: ${brief(r.raw)}`];
  const failures: string[] = [];
  for (const k of LISTS) {
    const got = r.lists[k];
    const wanted = sorted(want[k]);
    if (!same(got, sorted(got))) failures.push(`${what}: ${k} isn't sorted as deep_show's reply sorts it: ${brief(got, 300)}`);
    if (same(sorted(got), wanted)) continue;
    const extra = sorted(got).filter((id) => !wanted.includes(id));
    const lacking = wanted.filter((id) => !got.includes(id));
    const parts = [extra.length ? `it holds ${some(extra)}` : '', lacking.length ? `it lacks ${some(lacking)}` : ''].filter((p) => p !== '');
    failures.push(`${what}: lists ${got.length} ${k}, not ${wanted.length}: ${parts.join('; ') || 'an ID is listed twice'}`);
  }
  return failures;
}

const timesNamed = (r: Reading): Map<string, number> => {
  const counts = new Map<string, number>();
  for (const o of r.outside) for (const id of o.ids) counts.set(id, (counts.get(id) ?? 0) + 1);
  return counts;
};

export function passFailures(r: Reading | null, want: Lists, what: string): string[] {
  if (!r) return [`${what}: ${NO_READING}`];
  const failures: string[] = [];
  if (r.result !== 'PASS') failures.push(`${what} is ${r.result}, not PASS: ${brief(r.raw)}`);
  const named = sorted([...timesNamed(r).keys()]);
  if (named.length) failures.push(`${what} raises ${CODE} naming ${some(named)}`);
  return [...failures, ...listFailures(r, want, what)];
}

export interface Named { id: string; at?: RegExp; says?: string }
export function outsideFailures(r: Reading | null, want: { lists: Lists; named: readonly Named[] }, what: string): string[] {
  if (!r) return [`${what}: ${NO_READING}`];
  const failures: string[] = [];
  if (r.result !== 'FAIL') failures.push(`${what} is ${r.result}, not FAIL: ${brief(r.raw)}`);
  const counts = timesNamed(r);
  for (const n of want.named) {
    const times = counts.get(n.id) ?? 0;
    if (times !== 1) failures.push(`${what}: ${CODE} names ${n.id} ${times} times, not once`);
    const issue = r.outside.find((o) => o.ids.includes(n.id));
    if (n.at && issue && !(issue.path !== null && n.at.test(issue.path))) failures.push(`${what}: ${CODE} names ${n.id} at ${brief(issue.path)}, not at ${n.says ?? String(n.at)}`);
  }
  const others = sorted([...counts.keys()].filter((id) => !want.named.some((n) => n.id === id)));
  if (others.length) failures.push(`${what}: ${CODE} names ${some(others)}, beyond ${want.named.map((n) => n.id).join(', ')}`);
  return [...failures, ...listFailures(r, want.lists, what)];
}

const names = (r: Reading, text: string): boolean => r.reasons.some((entry) => JSON.stringify(entry).includes(text));

export function blockedFailures(r: Reading | null, revision: string, what: string): string[] {
  if (!r) return [`${what}: ${NO_READING}`];
  const failures: string[] = [];
  if (r.result !== 'BLOCKED') failures.push(`${what} is ${r.result}, not BLOCKED: ${brief(r.raw)}`);
  if (!names(r, revision)) failures.push(`${what}: nothing on the row names the revision ${revision}: ${brief(r.reasons)}`);
  return failures;
}

export function refusedFailures(r: Reading | null, field: string, what: string): string[] {
  if (!r) return [`${what}: ${NO_READING}`];
  const failures: string[] = [];
  if (r.result === 'PASS') failures.push(`${what} is PASS, so the run was not refused: ${brief(r.raw)}`);
  if (!names(r, field)) failures.push(`${what}: nothing on the row names \`${field}\` as what the run is refused for: ${brief(r.reasons)}`);
  return failures;
}

export function fixOf(r: Reading | null, id: string, what: string): JsonObject[] | string {
  if (!r) return `${what}: ${NO_READING}`;
  const issue = r.outside.find((o) => o.ids.includes(id));
  if (!issue) return `${what}: no ${CODE} names ${id}: ${brief(r.raw)}`;
  return issue.fix ?? `${what}: the ${CODE} naming ${id} carries no fix as patch ops: ${brief(issue.raw)}`;
}
