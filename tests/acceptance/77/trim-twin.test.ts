import { describe, expect, it } from 'vitest';
import {
  AC, REQ, TIMEOUT, TRIM_PLANT, VERDICT, agentScenario, errorsIn, failsNaming, film, inSpan, putEvidence, rowOf, runShow, show, showFilm, stock, tOf,
  trimSpans, useBuilds, useTemp, type Film, type JsonObject,
} from './helpers.ts';

const { bin } = useBuilds();
const temp = useTemp();

function trimTimes(f: Film): number[] {
  const spans = trimSpans(f);
  expect(spans.length, `${f.label}: one channel or more keys a trim, so the plant has a stroke to change`).toBeGreaterThan(0);
  return inSpan(f, spans.flatMap(([a, b]) => [0, 1, 2, 3, 4].map((k) => Math.floor(a + ((b - a) * (2 * k + 1)) / 10) + 1)));
}

function determinismRow(f: Film, times: number[], planted?: string): JsonObject {
  const evidence = temp();
  stock(evidence, f, putEvidence);
  const check: JsonObject = { kind: 'document.determinism', compare: 'same_machine', at_times: times };
  const what = planted ? `${f.label} under ${planted}` : f.label;
  const [shown, verdict] = runShow(bin('deep-show full'), agentScenario(evidence, [showFilm(f.document), VERDICT], { requirements: [[REQ.determinism, check]], ...(planted ? { planted } : {}) }), what);
  expect(shown!['outcome'], `${what}: deep_show presents it: ${show(shown!)}`).toBe('presented');
  return rowOf(verdict!, REQ.determinism, `${what}: the verdict`);
}

describe(`${AC[4]} a planted strokes film whose trim keeps the last frame's length fails, naming the time`, () => {
  it(`${AC[4]} the strokes and paper film passes document.determinism at times inside its trims, and under ${TRIM_PLANT} it FAILs naming one of those times`, () => {
    const f = film('strokes-and-paper');
    const times = trimTimes(f);
    const control = determinismRow(f, times);
    expect(control['result'], `${f.label}: document.determinism passes at ${times.join(', ')} flicks unplanted: ${show(control)}`).toBe('PASS');
    const planted = determinismRow(f, times, TRIM_PLANT);
    expect(planted['result'], `${f.label}: the planted trim fails document.determinism: ${show(planted)}`).toBe('FAIL');
    const named = errorsIn(planted).map((i) => `t=${tOf(i)}: ${JSON.stringify(i).slice(0, 300)}`);
    failsNaming(named, new RegExp(`^t=(?:${times.join('|')}):`), `${f.label}: the planted trim (${TRIM_PLANT})`);
  }, TIMEOUT);
});
