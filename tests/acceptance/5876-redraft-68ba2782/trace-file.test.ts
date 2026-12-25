import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
  DOC, PACER, SORTER, STEP_RATE, TIMEOUT, WINDOW,
  evidenceBytes, frameCostRead, isObject, onlyOnTheReferenceMac, presented, rowsOf, runShow, scenario, show, showCall, sortingGame, str,
  useEvidence, useShowBuild, type JsonObject, type JsonValue, type Row,
} from '../5876-redraft-3c548282/helpers.ts';

const ID = '#5876.68ba2782';
useShowBuild();
const evidence = useEvidence();

const FRAME_RATE = 60;
const STEPS_IN_WINDOW = (WINDOW * STEP_RATE) / FRAME_RATE;
const STEP_KINDS = ['logic', 'world'];

interface Span { name: string; id: string | null; ms: number }
function traceEventsOf(text: string): JsonObject[] {
  let parsed: JsonValue;
  try { parsed = JSON.parse(text) as JsonValue; } catch (e) { return expect.fail(`the trace file is JSON: ${(e as Error).message}`); }
  const events = Array.isArray(parsed) ? parsed : isObject(parsed) && Array.isArray(parsed['traceEvents']) ? parsed['traceEvents'] : null;
  expect(events, `the trace file is trace-event JSON: a list of events or an object with traceEvents: ${text.slice(0, 400)}`).not.toBeNull();
  return events!.map((e, i) => {
    expect(isObject(e), `trace event ${i} is an object: ${show(e)}`).toBe(true);
    return e as JsonObject;
  });
}
function spansOf(events: JsonObject[]): Span[] {
  const spans: Span[] = [];
  const open = new Map<string, JsonObject[]>();
  events.forEach((e, i) => {
    const ph = str(e['ph'], `trace event ${i}'s ph`);
    if (ph === 'M') return;
    expect(typeof e['name'], `trace event ${i} has a name: ${show(e)}`).toBe('string');
    expect(typeof e['ts'] === 'number' && Number.isFinite(e['ts']), `trace event ${i} has a numeric ts in µs: ${show(e)}`).toBe(true);
    expect(e['pid'] !== undefined && e['tid'] !== undefined, `trace event ${i} has a pid and a tid: ${show(e)}`).toBe(true);
    const id = isObject(e['args']) && typeof e['args']['id'] === 'string' ? e['args']['id'] : null;
    const lane = `${String(e['pid'])}/${String(e['tid'])}`;
    if (ph === 'X') {
      expect(typeof e['dur'] === 'number' && (e['dur'] as number) >= 0, `complete event ${i} has a duration in µs: ${show(e)}`).toBe(true);
      spans.push({ name: e['name'] as string, id, ms: (e['dur'] as number) / 1000 });
    } else if (ph === 'B') {
      open.set(lane, [...(open.get(lane) ?? []), e]);
    } else if (ph === 'E') {
      const begun = open.get(lane)?.pop();
      expect(begun, `end event ${i} closes a begin event on its thread: ${show(e)}`).toBeDefined();
      const b = begun!;
      expect((e['ts'] as number) >= (b['ts'] as number), `end event ${i} is not before its begin`).toBe(true);
      spans.push({ name: b['name'] as string, id: isObject(b['args']) && typeof b['args']['id'] === 'string' ? b['args']['id'] : null, ms: ((e['ts'] as number) - (b['ts'] as number)) / 1000 });
    }
  });
  for (const [lane, left] of open) expect(left, `every begin event on ${lane} is closed`).toEqual([]);
  return spans;
}
const spansFor = (spans: Span[], row: Row): Span[] => spans.filter((s) => s.name === row.id || s.id === row.id);

describe(`${ID} frame_cost's trace file is trace-event JSON with one span for each pass and each step in the window, timed as the read's rows`, () => {
  it(`${ID} the sorting game's trace holds ${WINDOW} spans for each pass and ${STEPS_IN_WINDOW} for each logic item, and each row's spans average to its time within 0.01 ms`, async () => {
    const ev = evidence();
    const doc = DOC(4);
    const game = sortingGame(ev);
    const shown = runShow(scenario(ev, doc, [showCall(doc, game)]), 'the sorting game');
    expect(shown.ok, `deep-show run answers the sorting game's presentation: ${shown.text.slice(0, 800)}`).toBe(true);
    presented(shown.replies[0], 'the sorting game');

    const reply = frameCostRead(ev, doc, game, { trace: true });
    await onlyOnTheReferenceMac(reply);
    const sha = str(reply['trace'], `the read names its trace file by hash: ${show(reply)}`);
    expect(sha, 'the trace file\'s hash is a SHA-256').toMatch(/^[0-9a-f]{64}$/);
    const bytes = evidenceBytes(ev, sha);
    expect(bytes, `the trace file ${sha} is in the evidence store`).not.toBeNull();
    expect(createHash('sha256').update(bytes!).digest('hex'), 'the trace file\'s bytes hash to the name the read gives').toBe(sha);
    const spans = spansOf(traceEventsOf(bytes!.toString('utf8')));

    const rows = rowsOf(reply);
    const passes = rows.filter((r) => r.kind === 'pass');
    const steppers = rows.filter((r) => STEP_KINDS.includes(r.kind));
    expect(passes.length, `the read has a pass row: ${show(reply['rows'])}`).toBeGreaterThan(0);
    expect(steppers.map((r) => r.id).sort(), `the read has a step row for each logic item: ${show(reply['rows'])}`).toEqual(expect.arrayContaining([PACER, SORTER]));
    const off: string[] = [];
    const judge = (row: Row, count: number, ms: number | null, field: string): void => {
      const own = spansFor(spans, row);
      if (own.length !== count) { off.push(`${row.kind} ${row.id}: ${own.length} spans, not ${count}`); return; }
      if (ms === null) { off.push(`${row.kind} ${row.id}: the row has no ${field}`); return; }
      const mean = own.reduce((s, x) => s + x.ms, 0) / WINDOW;
      if (Math.abs(mean - ms) > 0.01) off.push(`${row.kind} ${row.id}: its spans come to ${mean.toFixed(4)} ms a frame, the row's ${field} ${ms}`);
    };
    for (const p of passes) judge(p, WINDOW, p.gpu_ms, 'gpu_ms');
    for (const s of steppers) judge(s, STEPS_IN_WINDOW, s.cpu_ms, 'cpu_ms');
    expect(off, `each pass and step row has its spans in the trace, timed as the row:\n  ${off.join('\n  ')}`).toEqual([]);
  }, TIMEOUT);
});
