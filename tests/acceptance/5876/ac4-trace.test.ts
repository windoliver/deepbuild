import { describe, expect, it } from 'vitest';
import {
  CRITERIA, DOC, TIMEOUT, WINDOW, binOf, escaped, evidenceText, failsNaming, frameCost, inconclusiveFailures, measuredRead, none, onReferenceMac,
  readAfterShows, sortingGame, traceFailures, traceSpans, useBuilds, useTemp,
} from './helpers.ts';

const ID = CRITERIA[4];
useBuilds(['show']);
const temp = useTemp();

describe(`${ID} the trace file holds the window's passes and steps`, () => {
  it(`${ID} the trace is trace-event JSON with one span for each pass and each step in the window, equal to the rows within 0.01 ms`, () => {
    const ev = temp();
    const [reply] = readAfterShows(binOf('show'), ev, DOC(30), [sortingGame(ev)], [frameCost(DOC(30), { at: 'step', trace: true })], 'the sorting game, traced');
    if (!onReferenceMac()) {
      none(inconclusiveFailures(reply, /reference Mac/i), 'off the reference Mac, the traced read');
      return;
    }
    const read = measuredRead(reply, 'the sorting game, traced');
    expect(read.trace, 'the read names its trace by SHA-256').toMatch(/^[0-9a-f]{64}$/);
    none(traceFailures(traceSpans(evidenceText(ev, read.trace as string), 'the trace'), read, WINDOW), 'the trace against the read');
  }, TIMEOUT);

  it(`${ID} the same trace with one pass span left out fails, naming the pass`, () => {
    const ev = temp();
    const [reply] = readAfterShows(binOf('show'), ev, DOC(31), [sortingGame(ev)], [frameCost(DOC(31), { at: 'step', trace: true })], 'the sorting game, traced');
    if (!onReferenceMac()) {
      none(inconclusiveFailures(reply, /reference Mac/i), 'off the reference Mac, the traced read');
      return;
    }
    const read = measuredRead(reply, 'the sorting game, traced');
    const spans = traceSpans(evidenceText(ev, read.trace as string), 'the trace');
    const pass = read.rows.find((r) => r.kind === 'pass')!;
    const first = spans.findIndex((s) => s.cat === 'pass' && s.name === pass.id);
    failsNaming(traceFailures(spans.filter((_, i) => i !== first), read, WINDOW), [new RegExp(`pass ${escaped(pass.id)} `)], 'the trace missing a span');
  }, TIMEOUT);
});
