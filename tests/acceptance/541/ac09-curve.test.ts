import { describe, expect, it } from 'vitest';
import { atSeconds, criterion, named, prebuild, runInput, stickEntry, type JsonObject } from './helpers.ts';
import { piece, shapedControls, sixtyHertz } from './fixtures.ts';

const CRITERION = "With `curve` 2, the 0.55 reading writes 16; the recorded entries replay to one input-track hash at 30, 60 and 144 frames a second";
const AC = criterion(9, CRITERION);

prebuild('deep-input');

const RATES = [30, 60, 144];
const DEAD_ZONE = 0.2;
const OUTER = 0.9;
const CURVE = 2;
const curved = (raw: number): number => Math.round(64 * Math.min(1, Math.max(0, (raw - DEAD_ZONE) / (OUTER - DEAD_ZONE))) ** CURVE);
const READINGS: [number, number][] = [[1.003, 0.55], [1.2531, 0.9], [1.7049, 0]];

describe(`${AC} a stick's curve`, () => {
  it(`${AC} with curve 2 the 0.55 reading writes 16, and the recorded entries replay to one input-track hash at 30, 60 and 144 frames a second`, () => {
    expect(READINGS.map(([, raw]) => curved(raw)), 'round(64 × ((0.55 − 0.2) ÷ (0.9 − 0.2))²) is 16; full tilt stays 64 and rest 0').toEqual([16, 64, 0]);
    const doc = piece('curve', shapedControls({ outer: OUTER, curve: CURVE }), [sixtyHertz()]);
    const ops: JsonObject[] = [...READINGS.map(([s, raw]) => ({ op: 'pad', stick: 'left', value: [raw, 0], t: atSeconds(s) })), { op: 'advance', t: atSeconds(2.5) }];
    const runs = runInput(doc, RATES, ops, 'the left stick with dead_zone 0.2, outer 0.9 and curve 2 read at 0.55, 0.9 and 0');
    for (const run of runs) {
      const entries = run.track.filter((e) => e.control === 'moves');
      expect(entries.map((e) => e.value), `at ${run.fps} frames a second the stick left writes ${entries.map(named).join('; ') || 'nothing'}`).toEqual(READINGS.map(([, raw]) => stickEntry('left', curved(raw), 0)));
    }
    expect(runs.map((r) => `${r.fps} fps: ${r.hash}`), 'the input track\'s hash at 30, 60 and 144 frames a second').toEqual(RATES.map((f) => `${f} fps: ${runs[0]!.hash}`));
  });
});
