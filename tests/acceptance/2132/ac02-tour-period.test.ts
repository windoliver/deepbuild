import { describe, expect, it } from 'vitest';
import { AC, STEP_60, TIMEOUT, bakeCall, live, logicBin, prebuild, show, tallyPiece, type JsonObject } from './helpers.ts';

prebuild(() => { logicBin(); });

const STEPS = 120;
const SECOND_MS = 1000;
const flickTour = (): JsonObject => tallyPiece({ tour: { idle_after: 0, keys: { a: [[0.000000001, 1]] } } }, ['a']);
const slowTour = (): JsonObject => tallyPiece({ tour: { idle_after: 0, keys: { a: [[0.5, 1]] } } }, ['a']);

async function timed(call: JsonObject, limitMs: number): Promise<{ reply: JsonObject | null; ms: number }> {
  const l = live();
  try {
    const about = await l.call({ call: 'about' });
    expect(about['interface'], `deep-logic answers about: ${show(about)}`).toBe('logic@1');
    const began = performance.now();
    const reply = await Promise.race([l.call(call), new Promise<null>((res) => setTimeout(() => res(null), limitMs))]);
    return { reply, ms: performance.now() - began };
  } finally {
    l.stop();
  }
}

function perStep(reply: JsonObject, what: string): number[] {
  const track = reply['track'];
  expect(Array.isArray(track), `${what}: the bake answers its track: ${show(reply)}`).toBe(true);
  const counts = new Map<number, number>();
  for (const e of track as JsonObject[]) {
    const k = Math.floor(Number(e['t']) / STEP_60);
    counts.set(k, (counts.get(k) ?? 0) + 1);
  }
  return [...counts.entries()].filter(([, n]) => n > 1).map(([k, n]) => k * 1000 + n);
}

describe(`${AC[2]} a looping tour whose period is shorter than a step does not write an entry per flick`, () => {
  it(`${AC[2]} control: a looping tour with a 0.5 s period bakes 120 steps within a second, a tour entry every 30 steps`, async () => {
    const { reply, ms } = await timed(bakeCall(slowTour(), { steps: STEPS }), SECOND_MS * 10);
    expect(reply, 'the control bake answers').not.toBeNull();
    expect(reply!['ok'], `the control bake bakes: ${show(reply)}`).toBe(true);
    expect(ms, `the control bake answers within a second (took ${Math.round(ms)} ms)`).toBeLessThanOrEqual(SECOND_MS);
    const tour = (reply!['track'] as JsonObject[]).filter((e) => e['writer'] === 'tour' && e['control'] === 'a');
    expect(tour.length, `the 0.5 s tour lays an entry at 0.5 s, 1.0 s, 1.5 s and 2.0 s of the 2 s bake: ${show(reply!['track'])}`).toBe(4);
  }, TIMEOUT);

  it(`${AC[2]} tour {idle_after: 0, keys: {a: [[0.000000001, 1]]}}, default loop, bake steps 120: answers within a second, with bad_input or a track of at most one entry per step`, async () => {
    const { reply, ms } = await timed(bakeCall(flickTour(), { steps: STEPS }), SECOND_MS);
    expect(reply, `the bake answers within a second (no reply after ${Math.round(ms)} ms; the process was stopped)`).not.toBeNull();
    expect(ms, `the bake answers within a second (took ${Math.round(ms)} ms)`).toBeLessThanOrEqual(SECOND_MS);
    if (reply!['ok'] === false) {
      expect(reply!['code'], `a refusal is bad_input: ${show(reply)}`).toBe('bad_input');
      return;
    }
    expect(reply!['ok'], `the bake bakes or refuses with bad_input: ${show(reply).slice(0, 600)}`).toBe(true);
    const track = reply!['track'] as JsonObject[];
    expect(track.length, `at most one entry per step: ${track.length} entries over ${STEPS} steps`).toBeLessThanOrEqual(STEPS + 1);
    expect(perStep(reply!, 'the bake'), 'no step holds more than one entry (step × 1000 + its entries)').toEqual([]);
  }, TIMEOUT);
});
