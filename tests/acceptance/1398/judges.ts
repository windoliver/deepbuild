export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };

export function isObject(v: JsonValue | undefined): v is JsonObject {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}
export const brief = (v: JsonValue | undefined, n = 1500): string => (JSON.stringify(v) ?? 'undefined').slice(0, n);

export const KINDS = [
  'feature_absent', 'quirk_withheld', 'pipeline_fallback', 'timing_fallback', 'software_adapter', 'ladder_rung', 'live_only_fallback',
  'light_fallback', 'encode_fallback',
] as const;
export const FEATURE_ABSENT = 'feature_absent';
export const ENCODE_FALLBACK = 'encode_fallback';
export const PANCAKED = 'pancaked_near_plane';
export const WITHHELD_FEATURE = 'depth_clip_control';

export interface Row { kind: string; name: string; consequence: string }
export interface Listed { rows: Row[]; failures: string[] }
export const rowText = (r: Row): string => `{kind: ${r.kind}, name: ${r.name}, consequence: ${r.consequence}}`;
const keyOf = (r: Row): string => `${r.kind}\u0000${r.name}`;

export function listOf(holder: JsonObject | undefined, what: string): Listed {
  const list = holder?.['degradations'];
  if (!Array.isArray(list)) {
    return { rows: [], failures: [`${what} holds no degradations list (an absent list is not an empty one): ${brief(holder, 160)}`] };
  }
  const rows: Row[] = [];
  const failures: string[] = [];
  list.forEach((entry, i) => {
    if (!isObject(entry)) { failures.push(`${what}: degradations[${i}] is no {kind, name, consequence} row: ${brief(entry, 200)}`); return; }
    const { kind, name, consequence } = entry;
    if (typeof kind !== 'string' || !(KINDS as readonly string[]).includes(kind)) {
      failures.push(`${what}: degradations[${i}].kind is ${brief(kind, 80)}, not one of the closed list ${KINDS.join(', ')}`);
      return;
    }
    if (typeof name !== 'string' || name === '') { failures.push(`${what}: degradations[${i}].name is ${brief(name, 80)}, not a name`); return; }
    if (typeof consequence !== 'string' || consequence === '') { failures.push(`${what}: degradations[${i}].consequence is ${brief(consequence, 80)}, not a consequence`); return; }
    rows.push({ kind, name, consequence });
  });
  for (let i = 1; i < rows.length; i++) {
    const [a, b] = [rows[i - 1]!, rows[i]!];
    if (keyOf(a) === keyOf(b)) failures.push(`${what}: degradations holds the row ${rowText(b)} twice: the list is deduplicated on kind and name`);
    else if (a.kind > b.kind || (a.kind === b.kind && a.name > b.name)) failures.push(`${what}: degradations isn't sorted on kind and name: ${rowText(a)} comes before ${rowText(b)}`);
  }
  return { rows, failures };
}

export interface Keys { keys: string[]; failures: string[] }
export function pipelinesOf(holder: JsonObject | undefined, what: string): Keys {
  const list = holder?.['pipelines'];
  if (!Array.isArray(list)) return { keys: [], failures: [`${what} holds no pipelines list: ${brief(holder, 160)}`] };
  const keys: string[] = [];
  const failures: string[] = [];
  list.forEach((k, i) => {
    if (typeof k === 'string' && k !== '') keys.push(k);
    else failures.push(`${what}: pipelines[${i}] is ${brief(k, 80)}, not a pipeline's key`);
  });
  return { keys, failures };
}

export const says = (r: Row, word: string): boolean => r.name.includes(word) || r.consequence.includes(word);
export const rowsOf = (rows: readonly Row[], kind: string, word?: string): Row[] => rows.filter((r) => r.kind === kind && (word === undefined || says(r, word)));

export function absentFailures(l: Listed, what: string): string[] {
  if (l.failures.length) return l.failures;
  if (rowsOf(l.rows, FEATURE_ABSENT, PANCAKED).length > 0) return [];
  return [`${what}: no ${FEATURE_ABSENT} row names ${PANCAKED} though the device was created without ${WITHHELD_FEATURE}: ${brief(l.rows as unknown as JsonValue, 600)}`];
}
export function grantedFailures(l: Listed, what: string): string[] {
  if (l.failures.length) return l.failures;
  return rowsOf(l.rows, FEATURE_ABSENT, PANCAKED).map((r) => `${what}: lists ${rowText(r)} though the device was granted ${WITHHELD_FEATURE}`);
}
export function oneRowFailures(l: Listed, kind: string, word: string, what: string): string[] {
  if (l.failures.length) return l.failures;
  const found = rowsOf(l.rows, kind, word);
  return found.length === 1 ? [] : [`${what}: ${found.length} ${kind} rows name ${word}, not one row: ${brief(l.rows.slice(0, 6) as unknown as JsonValue, 600)}`];
}

export function carriedFailures(first: readonly Row[], second: Listed, what: string): string[] {
  if (second.failures.length) return second.failures;
  const before = new Set(first.map(keyOf));
  return second.rows.filter((r) => before.has(keyOf(r))).map((r) => `${what}: lists ${rowText(r)}, a row of the render before it`);
}
export function ownPipelineFailures(inProcess: Keys, alone: Keys, first: Keys, what: string): string[] {
  const failures = [...inProcess.failures, ...alone.failures, ...first.failures];
  if (failures.length) return failures;
  if (alone.keys.length === 0) return [`${what}: the same render alone in a fresh process lists no pipeline, though it drew a frame on the GPU`];
  const [own, earlier] = [new Set(alone.keys), new Set(first.keys)];
  if (!first.keys.some((k) => !own.has(k))) failures.push(`${what}: the render before it lists no pipeline this render doesn't use alone, though it drew a shadow pass and encoded frames this one never does: ${brief(first.keys, 400)}`);
  for (const k of new Set(inProcess.keys)) if (!own.has(k)) failures.push(`${what}: lists the pipeline ${k}, which the same render alone doesn't use${earlier.has(k) ? ' and the render before it did' : ''}`);
  const listed = new Set(inProcess.keys);
  for (const k of own) if (!listed.has(k)) failures.push(`${what}: doesn't list the pipeline ${k}, which the same render alone uses`);
  return failures;
}

export function namesRow(reply: JsonValue | undefined, row: Row): boolean {
  const text = JSON.stringify(reply) ?? '';
  return text.includes(row.kind) && text.includes(row.name);
}

export interface LaneFixture { fixture: string; result: string; reason: string }
export function laneFailures(fixtures: readonly LaneFixture[], adapter: string, what: string): string[] {
  if (fixtures.length === 0) return [`${what}: the lane lists no fixture on the adapter ${adapter}`];
  return fixtures.flatMap((f) => {
    if (f.result !== 'BLOCKED') return [`${what}: ${f.fixture} reports ${f.result} on the adapter ${adapter}, not BLOCKED: a paravirtual adapter isn't hardware, whatever device type it reports`];
    if (!f.reason.includes(adapter)) return [`${what}: ${f.fixture} is BLOCKED but its reason doesn't name the adapter ${adapter}: ${f.reason}`];
    return [];
  });
}

export type Purpose = 'draft' | 'delivery';
export type Fixture = 'explainer' | 'orbit' | 'city';
export const SPEED: Record<Fixture, { seconds: number; draft: number; delivery: number }> = {
  explainer: { seconds: 36, draft: 9, delivery: 18 },
  orbit: { seconds: 10, draft: 2.5, delivery: 5 },
  city: { seconds: 60, draft: 15, delivery: 30 },
};
export interface SpeedRun { seconds: number; start: string; rows: Row[] }
export interface SpeedReport { verdict: 'PASS' | 'FAIL' | 'INCONCLUSIVE'; reading: boolean; mean: number; limit: number; why: string }
export const mean = (xs: readonly number[]): number => xs.reduce((a, b) => a + b, 0) / xs.length;
const s = (x: number): string => `${x.toFixed(3)} s`;

function timed(fixture: Fixture, purpose: Purpose, runs: readonly SpeedRun[]): SpeedReport {
  const limit = SPEED[fixture][purpose];
  const what = `the ${fixture}'s ${purpose}`;
  if (runs.length !== 3) return { verdict: 'FAIL', reading: false, mean: NaN, limit, why: `${what}: ${runs.length} runs, not the 3 cold runs its speed is the mean of` };
  const warm = runs.findIndex((r) => r.start !== 'cold');
  if (warm >= 0) return { verdict: 'FAIL', reading: false, mean: NaN, limit, why: `${what}: run ${warm + 1} reads start ${JSON.stringify(runs[warm]!.start)}: a warm run is never averaged in` };
  const m = mean(runs.map((r) => r.seconds));
  return m <= limit
    ? { verdict: 'PASS', reading: false, mean: m, limit, why: `${what}: ${s(m)} as the mean of 3 cold runs, within its ${limit} s` }
    : { verdict: 'FAIL', reading: false, mean: m, limit, why: `${what}: ${s(m)} as the mean of 3 cold runs, over its ${limit} s` };
}

export function speedReport(fixture: Fixture, purpose: Purpose, runs: readonly SpeedRun[]): SpeedReport {
  const limit = SPEED[fixture][purpose];
  const carrying = runs.flatMap((r, i) => rowsOf(r.rows, ENCODE_FALLBACK).map((row) => ({ i, row })));
  if (carrying.length === 0) return timed(fixture, purpose, runs);
  const { i, row } = carrying[0]!;
  return {
    verdict: 'INCONCLUSIVE', reading: true, mean: runs.length ? mean(runs.map((r) => r.seconds)) : NaN, limit,
    why: `the ${fixture}'s ${purpose}: run ${i + 1} carries ${rowText(row)}, so its ${s(runs[i]!.seconds)} is a reading and never PASS against the ${limit} s`,
  };
}

export const speedReportCountingFallbackRuns = (fixture: Fixture, purpose: Purpose, runs: readonly SpeedRun[]): SpeedReport => timed(fixture, purpose, runs);

export function readingFailures(report: SpeedReport, runs: readonly SpeedRun[], what: string): string[] {
  const carrying = runs.flatMap((r, i) => rowsOf(r.rows, ENCODE_FALLBACK).map((row) => ({ i, row })));
  if (carrying.length === 0) return [];
  const failures: string[] = [];
  for (const { i, row } of carrying) {
    if (report.verdict !== 'INCONCLUSIVE' || !report.reading) failures.push(`${what}: reads ${report.verdict} though run ${i + 1} carries ${rowText(row)}: a run with this row is a reading, never counted against the limit`);
    else if (!report.why.includes(row.kind) || !report.why.includes(row.name)) failures.push(`${what}: the reading doesn't name the row ${rowText(row)}: ${report.why}`);
  }
  return failures;
}

export const cold3 = (seconds: number, rows: Row[] = []): SpeedRun[] => [1, 2, 3].map(() => ({ seconds, start: 'cold', rows }));

export function proveJudges(): void {
  const must = (ok: boolean, what: string): void => { if (!ok) throw Error(`the #1398 suite's own judge is wrong: ${what}`); };
  const names = (f: readonly string[], re: RegExp): boolean => f.length > 0 && f.some((x) => re.test(x));
  const pancake: JsonObject = { kind: FEATURE_ABSENT, name: WITHHELD_FEATURE, consequence: PANCAKED };
  const encode: JsonObject = { kind: ENCODE_FALLBACK, name: 'suite-surface@1.0.0', consequence: 'handed copies' };
  const of = (...rows: JsonValue[]): JsonObject => ({ degradations: rows, pipelines: ['scene3d/opaque', 'scene3d/shadow'] });

  must(names(listOf({}, 'a reply').failures, /holds no degradations list/), 'listOf reads an absent list as an empty one');
  must(names(listOf(undefined, 'no reply').failures, /holds no degradations list/), 'listOf passes no reply at all');
  must(listOf(of(), 'a reply').failures.length === 0 && listOf(of(), 'a reply').rows.length === 0, 'listOf fails an empty list');
  must(listOf(of(encode, pancake), 'a reply').failures.length === 0, 'listOf fails two rows sorted on kind and name');
  must(names(listOf(of(pancake, encode), 'a reply').failures, /isn't sorted on kind and name/), 'listOf passes rows out of order');
  must(names(listOf(of(pancake, pancake), 'a reply').failures, /twice/), 'listOf passes a row listed twice');
  must(names(listOf(of({ ...pancake, kind: 'slow_frame' }), 'a reply').failures, /not one of the closed list/), 'listOf passes a kind outside the closed list');
  must(names(listOf(of({ kind: FEATURE_ABSENT, name: WITHHELD_FEATURE }), 'a reply').failures, /consequence/), 'listOf passes a row with no consequence');
  must(names(listOf(of('feature_absent'), 'a reply').failures, /no \{kind, name, consequence\} row/), 'listOf passes a row that is a word');
  must(names(pipelinesOf({}, 'a reply').failures, /holds no pipelines list/) && pipelinesOf(of(), 'a reply').keys.length === 2, 'pipelinesOf');
  must(names(pipelinesOf({ pipelines: [7] }, 'a reply').failures, /not a pipeline's key/), 'pipelinesOf passes a key that is a number');

  const renamed = listOf(of({ kind: FEATURE_ABSENT, name: PANCAKED, consequence: 'the shadow pass clamps at its near plane' }), 'a reply');
  must(absentFailures(listOf(of(pancake), 'a reply'), 'a reply').length === 0 && absentFailures(renamed, 'a reply').length === 0, 'absentFailures fails the row, whichever field names the pancaked near plane');
  must(names(absentFailures(listOf(of(), 'a reply'), 'a reply'), /no feature_absent row names pancaked_near_plane/), 'absentFailures passes an empty list');
  must(names(absentFailures(listOf(of(encode), 'a reply'), 'a reply'), /no feature_absent row/), 'absentFailures passes another kind\'s row');
  must(names(absentFailures(listOf({}, 'a reply'), 'a reply'), /holds no degradations list/), 'absentFailures passes a reply with no list');
  must(grantedFailures(listOf(of(), 'a reply'), 'a reply').length === 0 && names(grantedFailures(listOf(of(pancake), 'a reply'), 'a reply'), /though the device was granted/), 'grantedFailures');
  must(names(grantedFailures(listOf({}, 'a reply'), 'a reply'), /holds no degradations list/), 'grantedFailures passes a reply with no list');

  const perFrame = Array.from({ length: 600 }, () => pancake);
  must(oneRowFailures(listOf(of(pancake), 'a receipt'), FEATURE_ABSENT, PANCAKED, 'a receipt').length === 0, 'oneRowFailures fails one row');
  must(names(listOf(of(...perFrame), 'a receipt').failures, /twice/), 'listOf passes a row a frame');
  must(names(oneRowFailures(listOf(of(), 'a receipt'), FEATURE_ABSENT, PANCAKED, 'a receipt'), /0 feature_absent rows/), 'oneRowFailures passes no row');

  const first = listOf(of(encode), 'the first').rows;
  must(carriedFailures(first, listOf(of(), 'the second'), 'the second').length === 0, 'carriedFailures fails a second render with no row');
  must(carriedFailures(first, listOf(of(pancake), 'the second'), 'the second').length === 0, 'carriedFailures fails a second render with a row of its own');
  must(names(carriedFailures(first, listOf(of(encode), 'the second'), 'the second'), /lists \{kind: encode_fallback, name: suite-surface@1\.0\.0.*a row of the render before it/), 'carriedFailures passes the first render\'s row in the second');
  const keys = (...k: string[]): Keys => ({ keys: k, failures: [] });
  must(ownPipelineFailures(keys('opaque', 'post'), keys('post', 'opaque'), keys('opaque', 'post', 'shadow', 'hash'), 'the second').length === 0, 'ownPipelineFailures fails a render that lists its own pipelines');
  must(names(ownPipelineFailures(keys('opaque', 'post', 'shadow'), keys('opaque', 'post'), keys('opaque', 'post', 'shadow'), 'the second'), /lists the pipeline shadow, which the same render alone doesn't use and the render before it did/), 'ownPipelineFailures passes an inherited pipeline');
  must(names(ownPipelineFailures(keys('opaque'), keys('opaque', 'post'), keys('shadow'), 'the second'), /doesn't list the pipeline post/), 'ownPipelineFailures passes a missing pipeline');
  must(names(ownPipelineFailures(keys(), keys(), keys('shadow'), 'the second'), /lists no pipeline/), 'ownPipelineFailures passes a render that used no pipeline');
  must(names(ownPipelineFailures(keys('opaque'), keys('opaque'), keys('opaque'), 'the second'), /lists no pipeline this render doesn't use alone/), 'ownPipelineFailures passes when the two renders can\'t be told apart');

  const row = listOf(of(pancake), 'a reply').rows[0]!;
  must(namesRow({ outcome: 'refused', degradations: [pancake] }, row) && !namesRow({ outcome: 'refused', code: 'fallback_list' }, row), 'namesRow');

  const paravirtual = 'Apple Paravirtual device';
  const lane = (result: string, reason: string): LaneFixture[] => ['exposure-doubles', 'lights-add'].map((f) => ({ fixture: `parity/relation/${f}.scene`, result, reason }));
  must(laneFailures(lane('BLOCKED', `the adapter is ${paravirtual}, a software adapter`), paravirtual, 'the lane').length === 0, 'laneFailures fails a lane that blocks every fixture, naming the adapter');
  must(names(laneFailures(lane('PASS', ''), paravirtual, 'the lane'), /reports PASS on the adapter Apple Paravirtual device, not BLOCKED/), 'laneFailures passes a lane that judges on the paravirtual adapter');
  must(names(laneFailures(lane('BLOCKED', 'no hardware'), paravirtual, 'the lane'), /doesn't name the adapter/), 'laneFailures passes a BLOCKED that names no adapter');
  must(names(laneFailures([], paravirtual, 'the lane'), /lists no fixture/), 'laneFailures passes a lane with no fixture');

  const fallback = listOf(of(encode), 'a receipt').rows;
  const clean = cold3(2);
  const carrying = [...cold3(2).slice(0, 2), ...cold3(2, fallback).slice(0, 1)];
  must(speedReport('orbit', 'draft', clean).verdict === 'PASS' && speedReport('orbit', 'draft', cold3(3)).verdict === 'FAIL', 'speedReport on clean runs');
  must(speedReport('orbit', 'draft', clean.slice(1)).verdict === 'FAIL', 'speedReport passes two runs');
  must(speedReport('orbit', 'draft', [...clean.slice(1), { seconds: 1, start: 'warm', rows: [] }]).verdict === 'FAIL', 'speedReport averages a warm run in');
  const own = speedReport('orbit', 'draft', carrying);
  must(own.verdict === 'INCONCLUSIVE' && own.reading && readingFailures(own, carrying, 'the orbit\'s draft').length === 0, 'speedReport counts a run carrying encode_fallback');
  const slow = speedReport('orbit', 'draft', cold3(9, fallback));
  must(slow.verdict === 'INCONCLUSIVE' && slow.reading, 'speedReport fails a slow run carrying encode_fallback, where it is a reading');
  const planted = speedReportCountingFallbackRuns('orbit', 'draft', carrying);
  must(planted.verdict === 'PASS', 'the planted judge no longer counts a run carrying encode_fallback');
  must(names(readingFailures(planted, carrying, 'the orbit\'s draft'), /reads PASS though run 3 carries \{kind: encode_fallback, name: suite-surface@1\.0\.0/), 'readingFailures passes the planted judge');
  must(readingFailures(speedReport('orbit', 'draft', clean), clean, 'the orbit\'s draft').length === 0, 'readingFailures fails clean runs');
}
