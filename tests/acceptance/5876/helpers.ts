import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { countTokens } from 'gpt-tokenizer/encoding/o200k_base';
import { expect } from 'vitest';
import {
  DOC, SESSION, arr, assemble, isObject, num, obj, presented, runShow, scenario, sceneDoc as logicScene, show, showCall,
  type JsonObject, type JsonValue, type Program,
} from '../213/helpers.ts';
import { sceneDoc as boxScene, effectsDoc, unlayered } from '../../../benchmarks/effects-scene.mjs';
import { judgeMachine } from '../../../scripts/benchmark.mjs';

export { DOC, arr, failsNaming, none, num, obj, show, useBuilds, binOf, useTemp, TIMEOUT, type JsonObject, type JsonValue } from '../213/helpers.ts';

export const CRITERIA = {
  1: '#5876.272b8824', 2: '#5876.3c548282', 3: '#5876.2cdd10ee', 4: '#5876.68ba2782', 5: '#5876.651ba07b', 6: '#5876.13e84bf5',
} as const;

export const WINDOW = 120;
export const ROWS = 10_000;
export const FULL_SCREEN: [number, number] = [3024, 1964];
export const PLANES = Array.from({ length: 8 }, (_, k) => `glass-${k}`);

export const machineJudged = (): { status: string; reason?: string } => judgeMachine() as { status: string; reason?: string };
export const onReferenceMac = (): boolean => machineJudged().status === 'PASS';

const CAMERA_TARGET = [0, 1, 0];
const AZIMUTH = (30 * Math.PI) / 180;
const ELEVATION = (25 * Math.PI) / 180;
const towardCamera = [Math.cos(ELEVATION) * Math.sin(AZIMUTH), Math.sin(ELEVATION), Math.cos(ELEVATION) * Math.cos(AZIMUTH)];

export function glassPlanes(): Record<string, JsonObject> {
  const out: Record<string, JsonObject> = {};
  PLANES.forEach((id, k) => {
    const d = 1 + k;
    out[id] = {
      id, kind: 'mark.box@1', name: id, order: `g${k}`,
      params: { size: [200, 200, 0.01], paint: { fill: { role: 'accent' }, opacity: 0.5 } },
      at: { pos: CAMERA_TARGET.map((c, i) => c + towardCamera[i]! * d), rot: [-25, 30, 0] },
    };
  });
  return out;
}

export function overdrawScene(withPlanes: boolean): JsonObject {
  const doc = boxScene({ title: 'Eight glass planes over a box row', budgetClass: 'export', size: FULL_SCREEN, boxes: 8 }) as JsonObject;
  return withPlanes ? { ...doc, items: { ...(doc['items'] as JsonObject), ...glassPlanes() } } : doc;
}

export function disagreeingScene(): JsonObject {
  const doc = unlayered(effectsDoc(FULL_SCREEN)) as JsonObject;
  return { ...doc, budget: { class: 'export' }, items: { ...(doc['items'] as JsonObject), ...glassPlanes() } };
}

const W = 4096;
const A = 65_536;
const GAPS = [1750, 701, 301, 132, 57, 23, 10, 4, 1];
const at = (i: string): string => `(i32.add (i32.const ${A}) (i32.shl (local.get ${i}) (i32.const 2)))`;
const gapPass = (g: number): string => `
    (local.set $i (i32.const ${g}))
    (block $o${g} (loop $ol${g}
      (br_if $o${g} (i32.ge_u (local.get $i) (i32.const ${ROWS})))
      (local.set $x (i32.load ${at('$i')}))
      (local.set $j (local.get $i))
      (block $in${g} (loop $il${g}
        (br_if $in${g} (i32.lt_u (local.get $j) (i32.const ${g})))
        (local.set $p (i32.sub (local.get $j) (i32.const ${g})))
        (br_if $in${g} (i32.le_s (i32.load ${at('$p')}) (local.get $x)))
        (i32.store ${at('$j')} (i32.load ${at('$p')}))
        (local.set $j (local.get $p))
        (br $il${g})))
      (i32.store ${at('$j')} (local.get $x))
      (local.set $i (i32.add (local.get $i) (i32.const 1)))
      (br $ol${g})))`;

export const sorter = (): Program => assemble('sorter_10000', `
(module
  (memory (export "memory") 2 2)
  (global (export "reads_at") i32 (i32.const 0))
  (global (export "writes_at") i32 (i32.const ${W}))
  (func (export "init") (param $seed i64))
  (func (export "step") (param $k i64)
    (local $i i32) (local $j i32) (local $p i32) (local $x i32) (local $s i32)
    (local.set $s (i32.add (i32.wrap_i64 (local.get $k)) (i32.const 1)))
    (local.set $i (i32.const 0))
    (block $f (loop $fl
      (br_if $f (i32.ge_u (local.get $i) (i32.const ${ROWS})))
      (local.set $s (i32.add (i32.mul (local.get $s) (i32.const 1103515245)) (i32.const 12345)))
      (i32.store ${at('$i')} (local.get $s))
      (local.set $i (i32.add (local.get $i) (i32.const 1)))
      (br $fl)))${GAPS.map(gapPass).join('')}
    (i32.store (i32.const ${W}) (i32.load (i32.const ${A})))))`);

export const ticker = (): Program => assemble('ticker_5876', `
(module
  (memory (export "memory") 1 1)
  (global (export "reads_at") i32 (i32.const 0))
  (global (export "writes_at") i32 (i32.const ${W}))
  (func (export "init") (param $seed i64))
  (func (export "step") (param $k i64)
    (i32.store (i32.const ${W}) (i32.wrap_i64 (local.get $k)))))`);

const ONE_I32 = { writes: { n: { type: 'i32' } } };
export const sortingGame = (evidence: string): JsonObject => logicScene(evidence, {
  title: 'A game whose step sorts 10,000 rows', span: '4s',
  logic: { sorter: { program: sorter(), params: ONE_I32 }, ticker: { program: ticker(), params: ONE_I32 } },
  items: { floor: { kind: 'mark.box@1', params: { size: [10, 0.1, 10] } } },
});

export interface FrameCostOptions { at?: 'step' | 'flick'; against?: number; trace?: boolean; cap?: number }
export const frameCost = (doc: string, o: FrameCostOptions = {}): JsonObject => ({
  call: 'deep_query', session: SESSION, doc, what: 'frame_cost', of: { t: '0s' }, at: o.at ?? 'flick', window: WINDOW,
  ...(o.against === undefined ? {} : { against: o.against }), ...(o.trace ? { trace: true } : {}), ...(o.cap === undefined ? {} : { cap: o.cap }),
});

export function readAfterShows(bin: string, evidence: string, doc: string, documents: JsonObject[], reads: JsonObject[], what: string, planted?: string): JsonObject[] {
  const sc = scenario(evidence, [doc], [...documents.map((d) => showCall(doc, d)), ...reads]);
  const replies = runShow(bin, planted ? { ...sc, planted } : sc, what);
  documents.forEach((_, i) => presented(replies[i], `${what}: revision ${i + 1}`));
  return replies.slice(documents.length);
}

export interface Row { kind: string; id: string; cpu_ms: number; gpu_ms: number; share: number; saves_ms: number; fuel?: number }
export interface Read { machine: JsonValue; profile: JsonValue; frame: { cpu: { p50: number; p95: number }; gpu: { p50: number; p95: number } }; rows: Row[]; against: JsonObject[]; trace: JsonValue }

const percentiles = (v: JsonValue | undefined, what: string): { p50: number; p95: number } => {
  const o = obj(v, what);
  return { p50: num(o['p50'], `${what}.p50`), p95: num(o['p95'], `${what}.p95`) };
};

export function measuredRead(reply: JsonObject | undefined, what: string): Read {
  expect(reply?.['code'], `${what}: the frame_cost read answers, not refuses: ${show(reply)}`).toBeUndefined();
  const r = reply!;
  expect(typeof r['machine'] === 'string' || isObject(r['machine']), `${what}: names its machine: ${show(r)}`).toBe(true);
  expect(typeof r['profile'] === 'string' || isObject(r['profile']), `${what}: names its build profile: ${show(r)}`).toBe(true);
  const frame = obj(r['frame'], `${what}: frame`);
  const rows = arr(r['rows'], `${what}: rows`).map((x, i) => {
    const o = obj(x, `${what}: rows[${i}]`);
    expect(['pass', 'module', 'logic', 'world', 'item'], `${what}: rows[${i}].kind`).toContain(o['kind']);
    return {
      kind: o['kind'] as string, id: String(o['id']), cpu_ms: num(o['cpu_ms'] ?? 0, `${what}: rows[${i}].cpu_ms`), gpu_ms: num(o['gpu_ms'] ?? 0, `${what}: rows[${i}].gpu_ms`),
      share: num(o['share'], `${what}: rows[${i}].share`), saves_ms: num(o['saves_ms'], `${what}: rows[${i}].saves_ms`),
      ...(typeof o['fuel'] === 'number' ? { fuel: o['fuel'] } : {}),
    };
  });
  return {
    machine: r['machine']!, profile: r['profile']!,
    frame: { cpu: percentiles(frame['cpu_ms'], `${what}: frame.cpu_ms`), gpu: percentiles(frame['gpu_ms'], `${what}: frame.gpu_ms`) },
    rows, against: Array.isArray(r['against']) ? r['against'].map((x, i) => obj(x, `${what}: against[${i}]`)) : [], trace: r['trace'] ?? null,
  };
}

const TIMED_KEYS = /(_ms|^share)$/;
function numbersIn(v: JsonValue | undefined, path: string, out: string[]): void {
  if (Array.isArray(v)) v.forEach((x, i) => numbersIn(x, `${path}[${i}]`, out));
  else if (isObject(v)) for (const [k, x] of Object.entries(v)) {
    if (typeof x === 'number' && (TIMED_KEYS.test(k) || ['frame', 'rows', 'against'].some((s) => path.includes(s)))) out.push(`${path}.${k} = ${x}`);
    else numbersIn(x, `${path}.${k}`, out);
  }
}

export function inconclusiveFailures(reply: JsonObject | undefined, why: RegExp): string[] {
  const failures: string[] = [];
  const r = reply ?? {};
  const said = Object.values(r).filter((v): v is string => typeof v === 'string');
  if (!said.includes('INCONCLUSIVE')) failures.push(`the read is not INCONCLUSIVE: ${show(r)}`);
  if (!why.test(JSON.stringify(r))) failures.push(`the read does not name why (${why}): ${show(r)}`);
  const numbers: string[] = [];
  numbersIn(r, 'read', numbers);
  for (const key of ['frame', 'rows', 'against']) {
    const v = r[key];
    if (v !== undefined && v !== null && !(Array.isArray(v) && v.length === 0)) numbers.push(`read.${key} = ${show(v)}`);
  }
  failures.push(...numbers.map((n) => `the read carries a number: ${n}`));
  return failures;
}

export const measured = (row: Row): number => row.cpu_ms + row.gpu_ms;

export function measuredRankFailures(rows: readonly Row[]): string[] {
  const out: string[] = [];
  for (let i = 1; i < rows.length; i++) {
    if (measured(rows[i]!) > measured(rows[i - 1]!)) out.push(`row ${rows[i]!.id} (measured ${measured(rows[i]!)} ms) is ranked below ${rows[i - 1]!.id} (measured ${measured(rows[i - 1]!)} ms)`);
  }
  return out;
}

export function estimateOrderDiffers(rows: readonly Row[]): boolean {
  const byEstimate = [...rows].sort((a, b) => b.saves_ms - a.saves_ms).map((r) => r.id);
  const byMeasure = [...rows].sort((a, b) => measured(b) - measured(a)).map((r) => r.id);
  return byEstimate.join('\n') !== byMeasure.join('\n');
}

export function cpuFailures(read: Read, item: string): string[] {
  const out: string[] = [];
  const cpuRows = read.rows.filter((r) => r.kind !== 'pass' && r.kind !== 'item');
  const first = [...cpuRows].sort((a, b) => b.cpu_ms - a.cpu_ms)[0];
  if (first?.id !== item || first.kind !== 'logic') out.push(`the first CPU row is ${first?.id ?? 'missing'}, not the logic item ${item}`);
  if (first?.id === item && typeof first.fuel !== 'number') out.push(`the row of ${item} carries no fuel`);
  const sum = cpuRows.reduce((s, r) => s + r.cpu_ms, 0);
  if (Math.abs(sum - read.frame.cpu.p50) > 0.05 * read.frame.cpu.p50) out.push(`the rows' CPU times sum to ${sum} ms, not within 5% of the frame's ${read.frame.cpu.p50} ms`);
  return out;
}

export const tokensOf = (reply: JsonObject | undefined): number => countTokens(JSON.stringify(reply ?? null));

export function evidenceText(evidence: string, sha: string): string {
  return readFileSync(join(evidence, sha.slice(0, 2), sha.slice(2)), 'utf8');
}

export interface Span { name: string; cat: string; ms: number }
export function traceSpans(text: string, what: string): Span[] {
  const parsed = JSON.parse(text) as JsonValue;
  const events = Array.isArray(parsed) ? parsed : arr(obj(parsed, `${what}: the trace`)['traceEvents'], `${what}: traceEvents`);
  return events.map((e, i) => obj(e, `${what}: event ${i}`)).filter((e) => e['ph'] === 'X').map((e, i) => {
    num(e['ts'], `${what}: span ${i}.ts`);
    return { name: String(e['name']), cat: String(e['cat'] ?? ''), ms: num(e['dur'], `${what}: span ${i}.dur`) / 1000 };
  });
}

export function traceFailures(spans: readonly Span[], read: Read, steps: number): string[] {
  const out: string[] = [];
  for (const row of read.rows.filter((r) => r.kind === 'pass')) {
    const mine = spans.filter((s) => s.cat === 'pass' && s.name === row.id);
    if (mine.length !== WINDOW) out.push(`pass ${row.id} has ${mine.length} spans, not one for each of the window's ${WINDOW} frames`);
    const mean = mine.reduce((s, x) => s + x.ms, 0) / Math.max(1, mine.length);
    if (Math.abs(mean - row.gpu_ms) > 0.01) out.push(`pass ${row.id}'s spans average ${mean} ms, the read says ${row.gpu_ms} ms`);
  }
  const stepSpans = spans.filter((s) => s.cat === 'step').length;
  if (stepSpans !== steps) out.push(`the trace holds ${stepSpans} step spans, not ${steps}`);
  return out;
}

export const HASH = /\b[0-9a-f]{64}\b/g;
export const escaped = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
