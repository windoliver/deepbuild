import type { CheckResult, Failure } from '@deepbuild/conformance';
import type { Code } from './codes.ts';

export const KIND = 'lipsync.video';
export const JOB = 'face.track';
const FLICKS = 705_600_000;
const SHA = /^[0-9a-f]{64}$/;

export interface Input { doc?: unknown; subject?: unknown; words?: unknown; track?: unknown; open_within?: unknown; rest_after?: unknown; open_at?: unknown; found_at?: unknown; by?: unknown }
export interface Reply { values?: Record<string, unknown>; keys?: Record<string, unknown> }
export interface Found { code: Code; [field: string]: unknown }
interface Track { open: number[]; found: boolean[] }
export type Opens = (track: Track, frame: number, openAt: number) => boolean;
interface Shown { subject: string; asset?: string; track?: string; model: string; weights: string; rate?: [number, number]; unrun?: { job: string; asset: string; model: string; weights: string }; found: Found[] }
export interface LipsyncResult extends CheckResult { lipsync: Shown }
interface Word { word: string; start: number; end: number }
interface Span { first: number; last: number; word?: string }

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const whole = (v: unknown): v is number => Number.isSafeInteger(v) && (v as number) >= 0;
const rateOf = (v: unknown): [number, number] | undefined => (Array.isArray(v) && v.length === 2 && whole(v[0]) && whole(v[1]) && v[0] > 0 && v[1] > 0 ? [v[0], v[1]] : undefined);
const failure = (test: string, message: string, assertion: boolean): Failure => ({ test, file: '', line: 0, stack: null, assertion, message });

const hasFace = (t: Track, g: number): boolean => g >= 0 && g < t.found.length && t.found[g] === true;
export const isOpen = (t: Track, g: number, openAt: number): boolean => hasFace(t, g) && t.open[g]! >= openAt;
const opensAt: Opens = (t, g, openAt) => isOpen(t, g, openAt) && (g === 0 || (hasFace(t, g - 1) && t.open[g - 1]! < openAt));

function ended(outcome: CheckResult['outcome'], shown: Shown, evidence: string[], message: string): LipsyncResult {
  return { outcome, testsRun: 0, failures: [failure(KIND, message, false)], evidence, read: [], mask: null, lipsync: shown };
}

function thresholds(input: Input): { openWithin: number; restAfter: number; openAt: number; foundAt: number } | string {
  const { open_within: openWithin = 1, rest_after: restAfter = 0.25, open_at: openAt = 0.15, found_at: foundAt = 0.98 } = input;
  if (!whole(openWithin)) return 'gives an open_within that isn\'t a whole number of frames, 0 or more';
  if (typeof restAfter !== 'number' || !(restAfter >= 0) || !Number.isFinite(restAfter)) return 'gives a rest_after that isn\'t a time in seconds, 0 or more';
  if (typeof openAt !== 'number' || !(openAt > 0 && openAt <= 1)) return 'gives an open_at that isn\'t above 0 and at most 1';
  if (typeof foundAt !== 'number' || !(foundAt > 0 && foundAt <= 1)) return 'gives a found_at that isn\'t above 0 and at most 1';
  return { openWithin, restAfter, openAt, foundAt };
}

export function* lipsync(input: Input, opens: Opens = opensAt, carries = true): Generator<string[], LipsyncResult, Reply> {
  const { doc, subject, words: lines, track } = input;
  const model = isObject(track) && typeof track.model === 'string' ? track.model : '';
  const weights = isObject(track) && typeof track.weights === 'string' ? track.weights : '';
  const shown: Shown = { subject: typeof subject === 'string' ? subject : '', model, weights, found: [] };
  const named = Array.isArray(lines) && lines.length > 0 && lines.every((l): l is string => typeof l === 'string' && l !== '') ? lines : undefined;
  const limits = thresholds(input);
  const wrong = typeof doc !== 'string' || !doc ? 'names no doc' : !shown.subject ? 'names no subject' : !named ? 'names no line in words' : !model || !SHA.test(weights) ? `names no ${JOB} model and weights in track` : typeof limits === 'string' ? limits : undefined;
  if (wrong !== undefined || typeof limits === 'string' || !named) return ended('ran_nothing', shown, [], `${KIND}'s input ${wrong}`);

  const keys = new Set<string>();
  const value = (reply: Reply, path: string): unknown => {
    for (const k of Array.isArray(reply.keys?.[path]) ? reply.keys[path] : []) if (typeof k === 'string') keys.add(k);
    const v = reply.values?.[path];
    return Array.isArray(v) ? v[0] ?? null : null;
  };
  const blocked = (message: string): LipsyncResult => ended('missing', shown, [...keys], `BLOCKED: ${message}`);

  const sources = [`strips/${shown.subject}/plays`, `items/${shown.subject}/plays`];
  const wordsOf = (line: string): string => `script/lines/${line}/words`;
  const first = yield [...sources, ...named.map(wordsOf)];
  const [strip, item] = sources.map((p) => value(first, p));
  const plays = isObject(strip) ? strip : isObject(item) ? item : undefined;
  if (!plays) return blocked(`${doc} holds neither ${sources[0]} nor ${sources[1]}: the subject is a strip of an asset or a video item`);
  const source = isObject(strip) ? sources[0]! : sources[1]!;
  const rate = rateOf(plays.rate);
  if (typeof plays.asset !== 'string' || !whole(plays.start) || !whole(plays.in) || !rate) return blocked(`${source} gives no asset, start, in and rate as a fraction; a rate ramp isn't read`);
  const { asset, start } = plays;
  shown.asset = asset;
  const spoken: Word[] = [];
  for (const line of named) {
    const list = value(first, wordsOf(line));
    const held = Array.isArray(list) && list.length > 0 && list.every((w) => isObject(w) && typeof w.word === 'string' && whole(w.start) && whole(w.end));
    if (!held) return blocked(`${wordsOf(line)} holds no words in ${doc}`);
    spoken.push(...(list as Word[]));
  }
  spoken.sort((a, b) => a.start - b.start);

  const listed = (Array.isArray(plays.attached) ? plays.attached : []).filter((s): s is string => typeof s === 'string');
  const second = listed.length ? yield listed.map((sha) => `records/${sha}`) : {};
  const sha = listed.find((s) => {
    const r = value(second, `records/${s}`);
    return isObject(r) && r.kind === JOB && r.asset_sha256 === asset && r.model === model && r.weights === weights;
  });
  if (!sha) {
    shown.unrun = { job: JOB, asset, model, weights };
    return blocked(`lipsync.track_unrun: ${asset} lists no ${JOB} record of ${model} with the weights ${weights}; run ${JOB} with ${model} on it first`);
  }
  const record = value(second, `records/${sha}`) as Record<string, unknown>;
  const fps = rateOf(record.rate);
  const { open, found } = record;
  if (!fps || !Array.isArray(open) || !Array.isArray(found) || open.length !== found.length) return blocked(`records/${sha} holds no rate and no open and found columns of one length`);
  shown.track = sha;
  shown.rate = fps;
  const table: Track = { open: open as number[], found: found as boolean[] };
  const { openWithin, restAfter, openAt, foundAt } = limits;

  const scale = BigInt(rate[1]) * BigInt(fps[1]) * BigInt(FLICKS);
  const frameAt = (t: number): number => Number(((BigInt(plays.in as number) * BigInt(rate[1]) + BigInt(Math.max(t, start) - start) * BigInt(rate[0])) * BigInt(fps[0])) / scale);
  const faces = (s: Span): number => { let n = 0; for (let g = s.first; g <= s.last; g++) if (hasFace(table, g)) n++; return n; };
  const seen = (s: Span): boolean => faces(s) / (s.last - s.first + 1) >= foundAt;
  const openings: number[] = [];
  for (let g = 0; g < table.open.length; g++) if (opens(table, g, openAt)) openings.push(g);

  const failures: Failure[] = [];
  const unjudged: Span[] = [];
  let judged = 0;
  let before: number | undefined;
  for (const w of spoken) {
    const f = frameAt(w.start);
    const from = before === undefined ? undefined : Math.min(before + openWithin, f);
    before = f;
    const span: Span = { first: Math.max(0, f - openWithin - 1), last: f + openWithin, word: w.word };
    if (!seen(span)) { unjudged.push(span); continue; }
    judged++;
    if (openings.some((g) => g >= f - openWithin && g <= f + openWithin)) continue;
    if (carries && from !== undefined && Array.from({ length: f - from + 1 }, (_, i) => from + i).every((g) => isOpen(table, g, openAt))) continue;
    const frames = openings.length ? Math.min(...openings.map((g) => Math.abs(g - f))) : null;
    shown.found.push({ code: 'lipsync.late', word: w.word, frames });
    failures.push(failure(w.word, `lipsync.late: ${w.word} starts on frame ${f}, and the mouth ${frames === null ? 'never opens' : `opens ${frames} frames from it`}, past open_within ${openWithin}`, true));
  }
  const rest = Math.round(restAfter * FLICKS);
  for (let i = 1; i < spoken.length; i++) {
    const [a, b] = [spoken[i - 1]!, spoken[i]!];
    if (b.start - a.end < rest) continue;
    const span: Span = { first: frameAt(a.end + rest), last: frameAt(b.start) - openWithin - 1 };
    if (span.first > span.last) continue;
    if (!seen(span)) { unjudged.push(span); continue; }
    judged++;
    const still: number[] = [];
    for (let g = span.first; g <= span.last; g++) if (isOpen(table, g, openAt)) still.push(g);
    if (!still.length) continue;
    const frames = [still[0]!, still.at(-1)!];
    shown.found.push({ code: 'lipsync.open_in_silence', span: [a.end, b.start], frames });
    failures.push(failure(`silence ${a.end}`, `lipsync.open_in_silence: the silence from ${a.end} to ${b.start} shows the mouth open from frame ${frames[0]} to frame ${frames[1]}`, true));
  }
  const runs: Span[] = [];
  const last = unjudged.length ? Math.max(table.found.length - 1, ...unjudged.map((s) => s.last)) : -1;
  for (let g = 0; g <= last; g++) {
    if (hasFace(table, g)) continue;
    const run = runs.at(-1);
    if (run && run.last === g - 1) run.last = g;
    else runs.push({ first: g, last: g });
  }
  for (const run of runs) {
    const left = unjudged.filter((s) => s.first <= run.last && s.last >= run.first);
    if (!left.length) continue;
    const words = left.flatMap((s) => (s.word === undefined ? [] : [s.word]));
    shown.found.push({ code: 'lipsync.no_face', frames: [run.first, run.last], words });
    failures.push(failure(`frames ${run.first}-${run.last}`, `INCONCLUSIVE: lipsync.no_face: frames ${run.first} to ${run.last} found no face${words.length ? `, so ${words.join(', ')} ${words.length === 1 ? 'isn\'t' : 'aren\'t'} judged` : ''}`, false));
  }
  const outcome = failures.some((f) => f.assertion) ? 'failed' : failures.length ? 'uncounted' : 'passed';
  return { outcome, testsRun: judged, failures, evidence: [...keys, sha], read: [], mask: null, lipsync: shown };
}
