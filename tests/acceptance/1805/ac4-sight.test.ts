import { describe, expect, it } from 'vitest';
import { TIMEOUT, binOf, useBuilds, useTemp } from '../213/helpers.ts';
import { logicBin, prebuild } from '../190/helpers.ts';
import { AC } from './helpers.ts';
import { TRIPS, changes, expectedSeen, oneOnOne, pacePath, seenOf, senseRun, walkPath, wallLayouts } from './senses.ts';
import { SIGHT, WALL, dist } from './sight.ts';
import { EYE } from './senses.ts';

useBuilds(['show']);
prebuild(() => { logicBin(); });
const temp = useTemp();
const LAYOUTS = 20;

describe(`${AC[4]} behave.sense sees within radius, keeps sight to lose_radius, never through a wall, and a library whose lose radius is its radius flickers`, () => {
  it(`${AC[4]} a target walking in at 1 m/s is first seen the step after it reads 10 m or less and lost the step after it reads more than 12 m, and pacing across 10 m changes seen once`, () => {
    const walk = walkPath(), pace = pacePath();
    const r = senseRun(binOf('show'), temp(), [], { walk: { frames: oneOnOne(walk.map((t) => [t])), cap: 4 }, pace: { frames: oneOnOne(pace.map((t) => [t])), cap: 4 } }, pace.length + 5, 'sight in the open');
    const near = walk.findIndex((t) => dist(EYE, t) <= SIGHT.radius);
    const far = walk.findIndex((t, k) => k > near && dist(EYE, t) > SIGHT.lose);
    const want = walk.map((_, k) => k > near && k <= far);
    expect(seenOf(r, 'walk').slice(0, walk.length), `seen from step ${near + 1} to step ${far}`).toEqual(want);
    expect(changes(seenOf(r, 'pace')), `pacing ±0.5 m across 10 m for ${TRIPS} round trips changes seen once`).toBe(1);
  }, TIMEOUT);

  it(`${AC[4]} a planted library whose lose radius equals its radius changes seen 16 times while pacing and fails, naming the agent`, () => {
    const pace = pacePath();
    const r = senseRun(binOf('show'), temp(), [], { pace: { frames: oneOnOne(pace.map((t) => [t])), cap: 4, plant: 'lose' } }, pace.length + 5, 'sight on the planted library');
    const n = changes(seenOf(r, 'pace'));
    const misses = n === 1 ? [] : [`agent 0: seen changed ${n} times pacing across 10 m, not once`];
    expect(misses, 'the judge that passes behave.sense finds the planted library wrong, naming the agent').toEqual(['agent 0: seen changed 16 times pacing across 10 m, not once']);
  }, TIMEOUT);

  it(`${AC[4]} behind a 3 m wall seen stays false in all 20 seeded layouts, and each layout's seen steps equal a brute-force f64 segment test's, one step later`, () => {
    const layouts = wallLayouts(LAYOUTS);
    const items = Object.fromEntries(layouts.map((l, i) => [`wall_${i}`, { frames: oneOnOne(l.walk.map((t) => [t, l.still])), cap: 4 }]));
    const r = senseRun(binOf('show'), temp(), [WALL], items, Math.max(...layouts.map((l) => l.walk.length)), 'sight past a wall');
    const misses: string[] = [];
    layouts.forEach((l, i) => {
      const still = seenOf(r, `wall_${i}`, 1).slice(0, l.walk.length);
      if (still.some(Boolean)) misses.push(`layout ${i}: the target behind the wall reads seen at step ${still.indexOf(true)}`);
      const want = expectedSeen(l.walk, [WALL]);
      const got = seenOf(r, `wall_${i}`, 0).slice(0, l.walk.length);
      const k = got.findIndex((s, j) => s !== want[j]);
      if (k >= 0) misses.push(`layout ${i} (x ${l.x.toFixed(3)}, z ±${l.z.toFixed(3)}): step ${k} reads seen ${got[k]}, the segment test one step earlier gives ${want[k]}`);
    });
    expect(misses, 'every layout as the brute-force segment test gives').toEqual([]);
  }, TIMEOUT);
});
