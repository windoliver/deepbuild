import { isObject, ladderName, type JsonObject, type JsonValue, type LadderName } from '../945/judges.ts';

export const MODULE = 'cells';
export const PART_ISSUE = 1979;
export const LEAST = 4;
export const KIND_REGISTRY = 'kind@1';

export function cellsLadderFailures(names: readonly string[]): string[] {
  const failures: string[] = [];
  const parsed = names.map((n) => ladderName(n)).filter((n): n is LadderName => n !== null && n.module === MODULE);
  if (parsed.length < LEAST) failures.push(`the ladder holds ${parsed.length} examples in ${MODULE}, fewer than ${LEAST}`);
  const numbers = parsed.map((n) => n.number);
  for (let number = 1; number <= Math.max(LEAST, ...numbers); number++) {
    const count = numbers.filter((n) => n === number).length;
    if (number <= LEAST ? count !== 1 : count > 1) failures.push(`the ladder holds ${count} examples named ${MODULE}_${String(number).padStart(2, '0')}_<idea>, not one`);
  }
  return failures;
}

export function cellsUsesOf(document: JsonObject): string[] {
  const items = isObject(document['items']) ? Object.values(document['items']) : [];
  return [...new Set(items.filter(isObject).map((item) => item['kind']).filter((k): k is string => typeof k === 'string'))].sort();
}

export interface CellsUser { name: string; uses: readonly string[] }
export interface PartEntry { entry: string; examples: JsonValue | undefined }
export interface PartReport { verdict: JsonValue | undefined; uncovered: readonly string[]; entries: readonly PartEntry[] }

const usersOf = (entry: string, users: readonly CellsUser[]): string[] => users.filter((u) => u.uses.includes(entry)).map((u) => u.name).sort();

export function noCellsKindFailures(available: readonly string[], users: readonly CellsUser[]): string[] {
  return users.filter((u) => !u.uses.some((kind) => available.includes(kind))).map((u) => `${u.name}: an example in ${MODULE}, yet its document holds no item of an available kind of ${MODULE} (${available.join(', ')}); it uses ${u.uses.join(', ') || 'no kind'}`);
}

export function unusedFailures(expected: readonly string[], users: readonly CellsUser[]): string[] {
  return expected.filter((entry) => usersOf(entry, users).length === 0).map((entry) => `${entry}: an available kind of ${MODULE}, yet no ${MODULE} example uses it`);
}

export function partReportFailures(expected: readonly string[], users: readonly CellsUser[], report: PartReport): string[] {
  const failures: string[] = [];
  for (const entry of expected) {
    const names = usersOf(entry, users);
    const row = report.entries.find((r) => r.entry === entry);
    if (!row) { failures.push(`${entry}: the ${MODULE} part's coverage report holds no entry for it`); continue; }
    const listed = Array.isArray(row.examples) ? row.examples.filter((n): n is string => typeof n === 'string').sort() : null;
    if (JSON.stringify(listed) !== JSON.stringify(names)) failures.push(`${entry}: the report says ${JSON.stringify(row.examples ?? null)} use it, yet by their stored documents ${JSON.stringify(names)} do`);
  }
  for (const row of report.entries) if (!expected.includes(row.entry)) failures.push(`${row.entry}: the ${MODULE} part's coverage report counts it, yet it is no available kind of ${MODULE}`);
  const unused = expected.filter((entry) => usersOf(entry, users).length === 0).sort();
  if (JSON.stringify([...report.uncovered].sort()) !== JSON.stringify(unused)) failures.push(`the report's uncovered ${JSON.stringify(report.uncovered)} are not the entries no ${MODULE} example uses, ${JSON.stringify(unused)}`);
  const verdict = unused.length === 0 ? 'PASS' : 'FAIL';
  if (report.verdict !== verdict) failures.push(`the report's verdict is ${JSON.stringify(report.verdict ?? null)}, not ${verdict}, with ${JSON.stringify(unused)} uncovered`);
  return failures;
}

export function notFailedFailures(name: string, mode: string, verdict: JsonValue | undefined): string[] {
  return verdict === 'FAIL' ? [`${name}: its run's ${mode} mode reads FAIL`] : [];
}
