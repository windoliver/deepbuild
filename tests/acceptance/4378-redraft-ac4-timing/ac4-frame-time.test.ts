import { describe, expect, it } from 'vitest';
import { DOC, film, issuesOf, none, present, runShow, scenario, show, type Line } from '../220/helpers.ts';
import { AC4, TIMEOUT, builtShow, judged, measuredFrames, scratch, writeJson } from './helpers.ts';
import { FRAMES, HZ, STEP, STEP_FLICKS } from './step.ts';

const VALUE_PART = '\\sqrt{\\value{k}}';
const FIXED_PART = 'r =';
const PARTS = [FIXED_PART, VALUE_PART];
const PATHS = ['items/fc/parts', 'items/fd/parts'];
const LAST_T = (FRAMES - 1) * STEP_FLICKS;
const framesCall: Line = { call: 'frames', doc: DOC.a, count: FRAMES, from: '0s', step: STEP };

function liveFormula(id: string, pos: [number, number]): Line {
  return {
    id, kind: 'vector@1', layer: 'main', name: `Live formula ${id}`, order: `d${id}`,
    params: {
      formula: { syntax: 'latex_math', parts: PARTS.map((source) => ({ source })), display: true, font: 'new_computer_modern_math', macros: [], values: { k: 1 } },
      size: [600, 120], colors: { currentColor: 'ink' }, alt: PARTS.join(' '),
    },
    at: { pos: [pos[0], pos[1], 0] },
  };
}
const liveFilm = (): Line => film('live-formulas', [liveFormula('fc', [50, 60]), liveFormula('fd', [50, 260])], {
  channels: { kc: { target: 'items/fc/params/formula/values/k', type: 'f32', keys: { k0: { t: '0s', value: 1, interp: 'linear' }, k1: { t: '2s', value: 1000 } } } },
  drivers: { kd: { target: 'items/fd/params/formula/values/k', expr: '1 + 499.5 * t', vars: { t: 'time' } } },
});

function framesOffTheStep(reply: Line | undefined): string[] {
  const frames: Line[] = Array.isArray(reply?.['frames']) ? reply['frames'] : [];
  if (frames.length !== FRAMES) return [`the frames call answers ${frames.length} frames, not ${FRAMES}: ${show(reply)}`];
  return frames.flatMap((f, k) => (f['t'] === k * STEP_FLICKS ? [] : [`frame ${k} is at ${String(f['t'])} flicks, not ${k * STEP_FLICKS}`]));
}

function valuePartWidth(reply: Line | undefined, path: string, what: string): number {
  const parts = reply?.['values']?.[path];
  expect(Array.isArray(parts) && parts.length === PARTS.length, `${what}: eval's values["${path}"] is the live formula's ${PARTS.length} parts: ${show(reply?.['values'] ?? reply)}`).toBe(true);
  const part = (parts as Line[]).find((p) => p['source'] === VALUE_PART);
  const box = part?.['box'];
  expect(Array.isArray(box) && box.length === 4 && box.every((v: unknown) => typeof v === 'number' && Number.isFinite(v)), `${what}: ${path} holds the part ${VALUE_PART} with a box [x, y, w, h]: ${show(parts)}`).toBe(true);
  return box[2] as number;
}

describe(`${AC4} a formula bound to a channel or a driver updates at 120 Hz in the canvas, with no offline job`, () => {
  it(`${AC4} each frame of the channel- and driver-bound formulas over 2 s at 120 Hz, stepped ${STEP} apart, evaluates within 1/120 s (8.33 ms) at p99 by judgeLimit`, async () => {
    const debug = builtShow('debug');
    const steady = runShow(debug, scenario(scratch(), [present(DOC.a, film('no-live-formula', [])), framesCall]));
    expect(steady[0]?.['outcome'], `a film with no live formula is presented: ${show(steady[0])}`).toBe('presented');
    none(framesOffTheStep(steady[1]), `deep-show takes the frames call {count: ${FRAMES}, from: "0s", step: "${STEP}"}`);

    const store = scratch();
    const live = runShow(debug, scenario(store, [present(DOC.a, liveFilm()), ...[0, LAST_T].map((t) => ({ call: 'eval', doc: DOC.a, t, paths: PATHS }))]));
    expect(live[0]?.['outcome'], `the film with the channel-bound formula fc and the driver-bound formula fd is presented: ${show(live[0])}`).toBe('presented');
    const errors = issuesOf(live[0]!, store).filter((i) => i['severity'] === 'error');
    expect(errors, `presenting the live formulas raises no error: ${show(errors)}`).toEqual([]);
    for (const path of PATHS) {
      const first = valuePartWidth(live[1], path, 'at 0 s, k = 1');
      const last = valuePartWidth(live[2], path, `at the last frame, ${LAST_T} flicks, k near 1000`);
      expect(last, `${path}: ${VALUE_PART} is wider with k near 1000 (${last} u) than with k = 1 (${first} u)`).toBeGreaterThan(first);
    }

    const release = builtShow('release');
    const file = writeJson(scratch(), 'scenario.json', scenario(scratch(), [present(DOC.a, liveFilm()), framesCall]));
    await judged(1000 / HZ, measuredFrames(release, file), `the live formulas, frame_ms p99 per run of ${FRAMES} frames`);
  }, TIMEOUT);
});
