import { isObject, ladderName, type JsonObject, type JsonValue, type LadderName } from '../945/judges.ts';

export const MODULE = 'physics';
export const PART_ISSUE = 1075;
export const LEAST = 4;
export const KIND_REGISTRY = 'kind@1';
export const BODY_REGISTRY = 'body@1';
export const BREAKOUT = 'physics_04_breakout';
export const BRICKS = 'bricks';
export const BRICKS_BY = 3_600;
export const WORLD_STEP_RATE = 120;

const stepText = (step: number): string => step.toLocaleString('en-US');

export function physicsLadderFailures(names: readonly string[]): string[] {
  const failures: string[] = [];
  const parsed = names.map((n) => ladderName(n)).filter((n): n is LadderName => n !== null && n.module === MODULE);
  if (parsed.length < LEAST) failures.push(`the ladder holds ${parsed.length} examples in ${MODULE}, fewer than ${LEAST}`);
  const numbers = parsed.map((n) => n.number);
  for (let number = 1; number <= Math.max(LEAST, ...numbers); number++) {
    const count = numbers.filter((n) => n === number).length;
    if (number <= LEAST ? count !== 1 : count > 1) failures.push(`the ladder holds ${count} examples named ${MODULE}_${String(number).padStart(2, '0')}_<idea>, not one`);
  }
  if (!names.includes(BREAKOUT)) failures.push(`the ladder holds no ${BREAKOUT}`);
  return failures;
}

export function worldsOf(document: JsonObject): [string, JsonObject][] {
  const worlds = isObject(document['worlds']) ? document['worlds'] : {};
  return Object.entries(worlds).filter((entry): entry is [string, JsonObject] => isObject(entry[1])).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
}

export const worldRateOf = (world: JsonObject): number => (typeof world['step_rate'] === 'number' ? world['step_rate'] : WORLD_STEP_RATE);

export function physicsUsesOf(document: JsonObject): string[] {
  const items = isObject(document['items']) ? Object.values(document['items']) : [];
  const kinds = items.filter(isObject).map((item) => item['kind']).filter((k): k is string => typeof k === 'string');
  const bodies = worldsOf(document).flatMap(([, world]) => (isObject(world['bodies']) ? Object.values(world['bodies']) : []))
    .filter(isObject).map((body) => body['kind']).filter((k): k is string => typeof k === 'string').map((k) => `${BODY_REGISTRY}.${k}`);
  return [...new Set([...kinds, ...bodies])].sort();
}

export function listedBodyKinds(lists: readonly JsonValue[]): string[] {
  return lists.filter(isObject).map((entry) => entry['name']).filter((n): n is string => typeof n === 'string' && n.startsWith(`${BODY_REGISTRY}.`)).sort();
}

export interface PhysicsUser { name: string; uses: readonly string[] }
export interface PartEntry { entry: string; examples: JsonValue | undefined }
export interface PartReport { verdict: JsonValue | undefined; uncovered: readonly string[]; entries: readonly PartEntry[] }

const usersOf = (entry: string, users: readonly PhysicsUser[]): string[] => users.filter((u) => u.uses.includes(entry)).map((u) => u.name).sort();

export function unusedFailures(expected: readonly string[], users: readonly PhysicsUser[]): string[] {
  return expected.filter((entry) => usersOf(entry, users).length === 0).map((entry) => `${entry}: an available kind of ${MODULE}, yet no ${MODULE} example uses it`);
}

export function partReportFailures(expected: readonly string[], users: readonly PhysicsUser[], report: PartReport): string[] {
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

export function bricksOf(value: JsonValue | undefined): number | null {
  if (typeof value === 'number') return value;
  if (Array.isArray(value) && value.length === 1 && typeof value[0] === 'number') return value[0];
  return null;
}

export interface BreakoutSide {
  goal: JsonValue | undefined; goalAt: number | null; bricks: readonly (number | null)[];
  ranVerdict: JsonValue | undefined; ranGoal: JsonValue | undefined; ranStep: JsonValue | undefined;
}

export function breakoutFailures(side: BreakoutSide): string[] {
  const failures: string[] = [];
  const say = (problem: string): void => { failures.push(`${BREAKOUT}: ${problem}`); };
  if (side.ranVerdict !== 'PASS') say(`its corpus run's bot part reads ${JSON.stringify(side.ranVerdict ?? null)}, not PASS`);
  if (side.ranGoal !== side.goal) say(`its corpus run names the goal ${JSON.stringify(side.ranGoal ?? null)}, not its own ${JSON.stringify(side.goal ?? null)}`);
  if (side.goalAt === null || side.goalAt >= BRICKS_BY) say(`its bot's recorded track doesn't reach its end state by step ${stepText(BRICKS_BY)} (first reached at ${side.goalAt === null ? 'no step' : `step ${stepText(side.goalAt)}`})`);
  if (side.ranStep !== side.goalAt) say(`its corpus run says its end state was reached at step ${JSON.stringify(side.ranStep ?? null)}, where a play of its recorded track first reaches it at step ${String(side.goalAt)}`);
  const first = side.bricks[0] ?? null;
  if (first === null || first <= 0) say(`its ${BRICKS} array reads ${String(first)} at its first step, not a wall of bricks left to clear`);
  if (side.goalAt !== null) {
    const there = side.bricks[side.goalAt] ?? null;
    if (there !== 0) say(`its end state holds at step ${side.goalAt} with ${BRICKS} == ${String(there)}, not ${BRICKS} == 0`);
    const cleared = side.bricks.findIndex((b) => b === 0);
    if (cleared >= 0 && cleared !== side.goalAt) say(`its ${BRICKS} array first reads 0 at step ${cleared}, yet its end state first holds at step ${side.goalAt}`);
  }
  return failures;
}

export interface WorldSteps { id: string; rate: number; stepHashes: readonly string[] }

export function worldStepFailures(name: string, bakes: readonly WorldSteps[], rate: number, step: number, player: Readonly<Record<string, string | null>>): string[] {
  const failures: string[] = [];
  for (const bake of bakes) {
    const at = (step * bake.rate) / rate;
    const app = Number.isInteger(at) ? bake.stepHashes[at] : undefined;
    if (typeof app !== 'string') { failures.push(`${name}: the app gives no step hash of its world ${bake.id} at step ${step} (its step ${at} at ${bake.rate} Hz)`); continue; }
    if (player[bake.id] !== app) failures.push(`${name}: the web player's step hash of its world ${bake.id} at step ${step} is ${String(player[bake.id])}, the app's ${app}`);
  }
  return failures;
}
