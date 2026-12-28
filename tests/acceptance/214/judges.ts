export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };
export type Pixel = [number, number];

export const isObject = (v: JsonValue | undefined): v is JsonObject => typeof v === 'object' && v !== null && !Array.isArray(v);
export const brief = (v: unknown, n = 1200): string => (JSON.stringify(v) ?? 'undefined').slice(0, n);
const list = (v: JsonValue | undefined): JsonValue[] => (Array.isArray(v) ? v : []);
const wholeNumbers = (v: JsonValue | undefined): number[] | null =>
  (Array.isArray(v) && v.every((x) => typeof x === 'number' && Number.isInteger(x)) ? (v as number[]) : null);
const same = (a: readonly number[], b: readonly number[]): boolean => a.length === b.length && a.every((x, i) => x === b[i]);

export type ChunkField = 'chunk_uploads' | 'bounds_passes';
export function chunksIn(frame: JsonObject, field: ChunkField, item: string): number[] | null {
  const map = frame[field];
  return isObject(map) ? wholeNumbers(map[item]) : null;
}
export function chunkListFailures(frames: readonly JsonObject[], field: ChunkField, item: string, expected: ReadonlyMap<number, readonly number[]>): string[] {
  const failures: string[] = [];
  for (const [n, want] of expected) {
    const frame = frames.find((f) => f['frame'] === n);
    if (!frame) { failures.push(`${item}: frame ${n} isn't in the reply`); continue; }
    const got = chunksIn(frame, field, item);
    if (got === null) failures.push(`${item}: frame ${n} reports no ${field} for it with counts (${field}: ${brief(frame[field] ?? null, 200)})`);
    else if (!same(got, want)) failures.push(`${item}: frame ${n} records ${got.length} in ${field}, chunks [${got.join(', ')}], not ${want.length}, [${want.join(', ')}]`);
  }
  return failures;
}
export function noMeshWorkFailures(frames: readonly JsonObject[], what: string): string[] {
  const failures: string[] = [];
  for (const frame of frames) {
    const n = String(frame['frame']);
    for (const field of ['chunk_uploads', 'bounds_passes'] as const) {
      const map = frame[field];
      if (!isObject(map)) failures.push(`${what}: frame ${n} reports no ${field} with counts`);
      else if (Object.keys(map).length) failures.push(`${what}: frame ${n} reports ${field} ${brief(map, 200)} though the scene holds no mesh from logic`);
    }
    if (typeof frame['chunk_ms'] !== 'number') failures.push(`${what}: frame ${n} reports no chunk_ms with timings`);
    else if (frame['chunk_ms'] !== 0) failures.push(`${what}: frame ${n} spent ${frame['chunk_ms']} ms on meshes from logic (chunk_ms) though the scene holds none`);
  }
  return failures;
}

export interface Click { what: string; at: Pixel; pick: string | null }
export function pickedAt(frame: JsonObject, at: Pixel): { pick: string | null; hits: number } | null {
  const click = list(frame['clicks']).filter(isObject).find((c) => Array.isArray(c['at']) && c['at'][0] === at[0] && c['at'][1] === at[1]);
  if (!click) return null;
  const pick = click['pick'];
  return { pick: typeof pick === 'string' ? pick : null, hits: list(click['hit']).length };
}
export function clickFailures(frame: JsonObject, wanted: readonly Click[]): string[] {
  const failures: string[] = [];
  for (const w of wanted) {
    const got = pickedAt(frame, w.at);
    const where = `frame ${String(frame['frame'])}, ${w.what} at px (${w.at[0]}, ${w.at[1]})`;
    if (!got) failures.push(`${where}: the frame answers no click there (clicks: ${brief(frame['clicks'] ?? null, 200)})`);
    else if (got.pick !== w.pick) failures.push(`${where}: the click picks ${got.pick ?? 'nothing'}, not ${w.pick ?? 'nothing'}`);
    else if (w.pick === null && got.hits !== 0) failures.push(`${where}: the click picks nothing but reports ${got.hits} hit`);
  }
  return failures;
}
export function projectionFailures(frame: JsonObject, expected: readonly Pixel[], what: string): string[] {
  const got = list(frame['projected']);
  if (got.length !== expected.length) return [`${what}: frame ${String(frame['frame'])} projects ${got.length} points, not the ${expected.length} asked (projected: ${brief(frame['projected'] ?? null, 200)})`];
  const failures: string[] = [];
  expected.forEach((want, i) => {
    const p = got[i];
    const ok = Array.isArray(p) && typeof p[0] === 'number' && typeof p[1] === 'number' && Math.abs(p[0] - want[0]) <= 0.5 && Math.abs(p[1] - want[1]) <= 0.5;
    if (!ok) failures.push(`${what}: point ${i} projects to ${brief(p ?? null, 80)}, and this suite's camera puts it at (${want[0].toFixed(2)}, ${want[1].toFixed(2)})`);
  });
  return failures;
}

export function hashOf(frames: readonly JsonObject[], n: number): string | null {
  const h = frames.find((f) => f['frame'] === n)?.['pixel_hash'];
  return typeof h === 'string' && h !== '' ? h : null;
}
export function seekFailures(played: readonly JsonObject[], seeked: readonly JsonObject[], at: readonly number[], what: string): string[] {
  const failures: string[] = [];
  for (const n of at) {
    const [p, s] = [hashOf(played, n), hashOf(seeked, n)];
    if (p === null || s === null) failures.push(`${what}: frame ${n} has no pixel hash played (${p ?? 'none'}) or after a seek (${s ?? 'none'})`);
    else if (p !== s) failures.push(`${what}: frame ${n} after a seek has pixel hash ${s.slice(0, 12)}, and played straight ${p.slice(0, 12)}`);
  }
  const distinct = new Set(at.map((n) => hashOf(played, n)));
  if (at.length > 1 && distinct.size !== at.length) failures.push(`${what}: the played frames ${at.join(', ')} don't all differ by pixel hash, so they don't show what changed between them`);
  return failures;
}

export interface RangeIssue { item: string | null; chunk: number | null; index: number | null; value: JsonValue | undefined; step: number | null; raw: JsonObject }
const own = (issue: JsonObject, name: string): JsonValue | undefined => {
  if (name in issue) return issue[name];
  const actual = issue['actual'];
  return isObject(actual) ? actual[name] : undefined;
};
const wholeOrNull = (v: JsonValue | undefined): number | null => (typeof v === 'number' && Number.isInteger(v) ? v : null);
export function rangeIssues(issues: JsonValue | undefined): RangeIssue[] {
  return list(issues).filter(isObject).filter((i) => i['code'] === 'mesh.out_of_range').map((raw) => {
    const item = own(raw, 'item');
    const ids = list(raw['ids']);
    return {
      item: typeof item === 'string' ? item : typeof ids[0] === 'string' ? ids[0] : null,
      chunk: wholeOrNull(own(raw, 'chunk')), index: wholeOrNull(own(raw, 'index')), value: own(raw, 'value'), step: wholeOrNull(own(raw, 'step')), raw,
    };
  });
}
export type Wanted = number | 'not finite';
const notFinite = (v: JsonValue | undefined): boolean => v === null || (typeof v === 'string' && /^-?(nan|inf(inity)?)$/i.test(v));
const valueIs = (v: JsonValue | undefined, want: Wanted): boolean => (want === 'not finite' ? notFinite(v) : v === want);
export interface WantedIssue { item: string; chunk: number; step: number; value: Wanted; index?: number }
export function rangeIssueFailures(issues: JsonValue | undefined, want: WantedIssue, what: string): string[] {
  const raised = rangeIssues(issues);
  const named = raised.filter((r) => r.item === want.item && r.chunk === want.chunk && r.step === want.step && valueIs(r.value, want.value)
    && (want.index === undefined || r.index === want.index));
  const shown = want.value === 'not finite' ? 'a value that is not finite' : `the value ${want.value}`;
  return named.length ? [] : [`${what}: no mesh.out_of_range names ${want.item}, chunk ${want.chunk}, ${shown}${want.index === undefined ? '' : `, index ${want.index}`} and step ${want.step}; raised: ${brief(raised.map((r) => r.raw), 600)}`];
}
export function strayRangeFailures(issues: JsonValue | undefined, item: string, sound: readonly number[], what: string): string[] {
  return rangeIssues(issues).filter((r) => r.item === item && (r.chunk === null || sound.includes(r.chunk)))
    .map((r) => `${what}: mesh.out_of_range names chunk ${String(r.chunk)} of ${item}, whose values are in range: ${brief(r.raw, 300)}`);
}
export function quietRangeFailures(issues: JsonValue | undefined, item: string, what: string): string[] {
  return rangeIssues(issues).filter((r) => r.item === item).map((r) => `${what}: mesh.out_of_range is raised for ${item}, chunk ${String(r.chunk)}, at a step that changes nothing: ${brief(r.raw, 300)}`);
}

export function vertexFailures(vertices: JsonValue | undefined, particles: Float64Array, frame: number, how: string, nu: number, tolerance = 1e-6): string[] {
  const count = particles.length / 3;
  const drawn = list(vertices);
  if (drawn.length !== count && drawn.length !== 2 * count) return [`frame ${frame} (${how}): the plate reports ${drawn.length} vertices, not the lattice's ${count} (or ${2 * count} two-sided)`];
  const failures: string[] = [];
  drawn.forEach((v, k) => {
    const i = k % count;
    const want = [particles[3 * i]!, particles[3 * i + 1]!, particles[3 * i + 2]!];
    const got = Array.isArray(v) && v.length === 3 && v.every((x) => typeof x === 'number') ? (v as number[]) : null;
    const gap = got ? Math.hypot(got[0]! - want[0]!, got[1]! - want[1]!, got[2]! - want[2]!) : Number.NaN;
    if (!(gap <= tolerance)) failures.push(`frame ${frame} (${how}): vertex ${k} (row ${Math.floor(i / nu)}, column ${i % nu}) is drawn at ${brief(v ?? null, 80)}, ${gap.toExponential(2)} m from the array's [${want.map((x) => x.toFixed(6)).join(', ')}]`);
  });
  return failures.slice(0, 6);
}

const PROSE = new Set(['fix', 'close']);
function wordsIn(v: JsonValue, out: string[]): void {
  if (typeof v === 'string') out.push(v.replace(/(\d),(?=\d{3}(\D|$))/g, '$1'));
  else if (typeof v === 'number') out.push(String(v));
  else if (Array.isArray(v)) for (const x of v) wordsIn(x, out);
  else if (isObject(v)) for (const [k, x] of Object.entries(v)) { out.push(k); wordsIn(x, out); }
}
function textOf(issue: JsonObject): string {
  const out: string[] = [];
  for (const [k, v] of Object.entries(issue)) if (!PROSE.has(k)) wordsIn(v, out);
  return out.join(' | ');
}
const namesWord = (text: string, word: string | number): boolean =>
  new RegExp(`(^|[^A-Za-z0-9_])${String(word).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}([^A-Za-z0-9_]|$)`).test(text);
const UNKNOWN = new Set(['unknown_kind', 'unknown_field']);
export const issuesOf = (reply: JsonObject): JsonObject[] => [...list(reply['issues']), ...list(reply['notices'])].filter(isObject);
export function refusalFailures(reply: JsonObject, names: readonly (string | number)[], what: string): string[] {
  if (reply['outcome'] !== 'refused') return [`${what} is ${String(reply['outcome'])} at check, not refused: ${brief(issuesOf(reply), 600)}`];
  const errors = issuesOf(reply).filter((i) => i['severity'] === 'error' && !UNKNOWN.has(String(i['code'])));
  const naming = errors.filter((i) => names.every((n) => namesWord(textOf(i), n)));
  return naming.length ? [] : [`${what} is refused, but no error of its own names ${names.join(' and ')}: ${brief(issuesOf(reply), 900)}`];
}
export function presentedFailures(reply: JsonObject, what: string): string[] {
  const failures: string[] = [];
  const unknown = issuesOf(reply).filter((i) => UNKNOWN.has(String(i['code'])));
  if (unknown.length) failures.push(`${what}: the check doesn't know ${brief(unknown.map((i) => [i['code'], i['path'] ?? i['ids'] ?? null]), 400)}`);
  if (reply['outcome'] !== 'presented') failures.push(`${what} is ${String(reply['outcome'])} at check, not presented: ${brief(issuesOf(reply), 900)}`);
  const errors = issuesOf(reply).filter((i) => i['severity'] === 'error');
  if (reply['outcome'] === 'presented' && errors.length) failures.push(`${what} is presented with errors: ${brief(errors, 600)}`);
  return failures;
}

export interface Height { seconds: number; y: number }
export function fallFailures(item: string, body: string, withMesh: readonly Height[], without: readonly Height[], surface: number): string[] {
  const failures: string[] = [];
  withMesh.forEach((h, i) => {
    const free = without[i];
    if (!free || free.seconds !== h.seconds) { failures.push(`${body}: no reading without ${item} at ${h.seconds} s to compare with`); return; }
    if (Math.abs(h.y - free.y) > 1e-9) failures.push(`${item} moved ${body}: at ${h.seconds} s it is at y = ${h.y.toFixed(4)} m, and with no ${item} in the scene at ${free.y.toFixed(4)} m; a mesh from logic is never a physics shape`);
  });
  const last = withMesh[withMesh.length - 1];
  const first = withMesh[0];
  if (!last || !first) return [`${body}: no height was read`];
  if (!(first.y > surface)) failures.push(`${body} starts at y = ${first.y.toFixed(3)} m, not above ${item}'s surface at ${surface} m`);
  if (!(last.y < surface - 3)) failures.push(`${item} stopped ${body}: at ${last.seconds} s it is at y = ${last.y.toFixed(3)} m, not 3 m below ${item}'s surface at ${surface} m`);
  return failures;
}

export function shadowFailures(shaded: readonly number[], lit: readonly number[], what: string): string[] {
  const floor = Math.min(...lit);
  if (!(lit.length > 0 && floor > 0.02)) return [`${what}: the lit ground reads a luminance of ${floor.toFixed(4)}, too dark to show a shadow on`];
  if (!shaded.length) return [`${what}: no point under the caster was read`];
  return shaded.filter((s) => !(s <= 0.75 * floor)).map((s) => `${what}: a point under it reads a luminance of ${s.toFixed(4)}, not 25% under the lit ground's ${floor.toFixed(4)}: no shadow lands there`);
}
export function litFailures(points: readonly number[], lit: readonly number[], what: string): string[] {
  const floor = Math.min(...lit);
  return points.filter((s) => !(Math.abs(s - floor) <= 0.1 * floor)).map((s) => `${what}: a point of the ground reads a luminance of ${s.toFixed(4)}, not the lit ground's ${floor.toFixed(4)}`);
}

export type State = 'PASS' | 'FAIL' | 'INCONCLUSIVE';
export interface Verdict { state: State; why: string }
const ISO = /^\d{4}-\d\d-\d\dT\d\d:\d\d(:\d\d)?(\.\d+)?(Z|[+-]\d\d:\d\d)$/;
export function tasteVerdict(call: JsonValue | undefined, issue: number, criterion: string, drawn: Readonly<Record<string, string>>): Verdict {
  const listed = Object.entries(drawn).map(([name, sha]) => `  ${name}  ${sha}`).join('\n');
  if (call === undefined) return { state: 'INCONCLUSIVE', why: `no taste call is recorded on these:\n${listed}` };
  if (!isObject(call)) return { state: 'FAIL', why: 'TASTE.json is not an object' };
  const verdict = call['verdict'];
  const who = call['who'];
  const when = call['when'];
  const shots = call['screenshots'];
  if (call['issue'] !== issue || call['criterion'] !== criterion) return { state: 'FAIL', why: `TASTE.json is a call on ${brief(call['criterion'])} of issue ${brief(call['issue'])}, not ${criterion}` };
  if (verdict !== 'looks_right' && verdict !== 'looks_wrong') return { state: 'FAIL', why: `TASTE.json's verdict is ${brief(verdict)}, neither looks_right nor looks_wrong` };
  if (typeof who !== 'string' || who.trim() === '') return { state: 'FAIL', why: 'TASTE.json names nobody who made the call' };
  if (typeof when !== 'string' || !ISO.test(when) || Number.isNaN(Date.parse(when))) return { state: 'FAIL', why: `TASTE.json's when is ${brief(when)}, not an ISO 8601 time` };
  if (!isObject(shots) || !same2(Object.keys(shots).sort(), Object.keys(drawn).sort())) return { state: 'FAIL', why: `TASTE.json's screenshots name ${brief(isObject(shots) ? Object.keys(shots) : shots)}, not ${Object.keys(drawn).join(', ')}` };
  const other = Object.keys(drawn).filter((name) => shots[name] !== drawn[name]);
  if (other.length) return { state: 'INCONCLUSIVE', why: `the call ${who} recorded at ${when} was made on other pictures than this run's (${other.join(', ')}):\n${listed}` };
  if (verdict === 'looks_wrong') return { state: 'FAIL', why: `the taste call ${who} recorded at ${when} says they look wrong${typeof call['note'] === 'string' ? `: ${call['note']}` : ''}` };
  return { state: 'PASS', why: `the taste call ${who} recorded at ${when} says they look right` };
}
const same2 = (a: readonly string[], b: readonly string[]): boolean => a.length === b.length && a.every((x, i) => x === b[i]);

export const median = (values: readonly number[]): number => {
  const s = [...values].sort((a, b) => a - b);
  return s.length % 2 ? s[(s.length - 1) / 2]! : (s[s.length / 2 - 1]! + s[s.length / 2]!) / 2;
};
export function chunkTimeOf(frames: readonly JsonObject[], item: string, chunk: number, from: number): { ms: number | null; failures: string[] } {
  const failures: string[] = [];
  const times: number[] = [];
  for (const frame of frames.filter((f) => typeof f['frame'] === 'number' && f['frame'] >= from)) {
    const n = String(frame['frame']);
    const up = chunksIn(frame, 'chunk_uploads', item);
    if (up === null || !same(up, [chunk])) failures.push(`${item}: frame ${n} rebuilds and uploads chunks ${up === null ? 'unreported' : `[${up.join(', ')}]`}, not chunk ${chunk} alone`);
    const ms = frame['chunk_ms'];
    if (typeof ms !== 'number' || !Number.isFinite(ms) || !(ms > 0)) failures.push(`${item}: frame ${n} reports chunk_ms ${brief(ms ?? null, 60)} with timings, not the time it spent rebuilding and uploading the chunk`);
    else times.push(ms);
  }
  if (!times.length && !failures.length) failures.push(`${item}: no frame from ${from} on was drawn`);
  return { ms: times.length ? median(times) : null, failures };
}

export interface BudgetTask { id: string; command: string[]; criterion: string; file: string; targets: Record<string, number> }
export function budgetTaskFailures(budgets: JsonValue | undefined, want: BudgetTask, timed: readonly string[], runs: string): string[] {
  const failures: string[] = [];
  const tasks = isObject(budgets) ? list(budgets['tasks']).filter(isObject) : [];
  const task = tasks.find((t) => t['id'] === want.id);
  if (!task) failures.push(`benchmarks/budgets.json holds no task ${want.id}, so no budget window measures ${want.criterion} against the merge base`);
  else {
    if (JSON.stringify(task['command']) !== JSON.stringify(want.command)) failures.push(`${want.id}.command is ${brief(task['command'], 200)}, not ${brief(want.command, 200)}`);
    if (JSON.stringify(task['targets']) !== JSON.stringify(want.targets)) failures.push(`${want.id}.targets is ${brief(task['targets'], 200)}, not ${brief(want.targets, 200)}`);
    if (!list(task['criteria']).includes(want.criterion)) failures.push(`${want.id}.criteria is ${brief(task['criteria'], 200)}: it doesn't name ${want.criterion}`);
  }
  if (!timed.includes(want.file)) failures.push(`${want.file} isn't a timed file of the lanes, so it would run without a timed grant`);
  if (!runs.includes(want.file)) failures.push(`benchmarks/canvas-world.mjs doesn't run ${want.file}`);
  return failures;
}
