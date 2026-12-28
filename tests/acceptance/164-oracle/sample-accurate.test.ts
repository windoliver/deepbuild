// Upstream: webaudio/the-audio-api/the-audiobuffersourcenode-interface/sample-accurate-scheduling.html at commit
// 2f57f45d21482f94b36123dfcec77ae7ab859bc1 of web-platform-tests.
// Ported from web-platform-tests, under its license:
//
// The 3-Clause BSD License
//
// Copyright © web-platform-tests contributors
//
// Redistribution and use in source and binary forms, with or without modification, are permitted provided that the
// following conditions are met:
//
// 1. Redistributions of source code must retain the above copyright notice, this list of conditions and the following
//    disclaimer.
// 2. Redistributions in binary form must reproduce the above copyright notice, this list of conditions and the
//    following disclaimer in the documentation and/or other materials provided with the distribution.
// 3. Neither the name of the copyright holder nor the names of its contributors may be used to endorse or promote
//    products derived from this software without specific prior written permission.
//
// THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS "AS IS" AND ANY EXPRESS OR IMPLIED WARRANTIES,
// INCLUDING, BUT NOT LIMITED TO, THE IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE ARE
// DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT HOLDER OR CONTRIBUTORS BE LIABLE FOR ANY DIRECT, INDIRECT, INCIDENTAL,
// SPECIAL, EXEMPLARY, OR CONSEQUENTIAL DAMAGES (INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR
// SERVICES; LOSS OF USE, DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER CAUSED AND ON ANY THEORY OF LIABILITY,
// WHETHER IN CONTRACT, STRICT LIABILITY, OR TORT (INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE
// OF THIS SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.
import { describe, expect, it } from 'vitest';
import {
  CRITERIA, FLICKS, FOLEY_DIR, PULSE_FRAMES, QUANTUM, TIMEOUT, VARIANTS, brief, doneJob, dropWorld, filmOf, foleyPlanCall, hitSpawn, hitsOf, impulse, installFoley, mixCall, mixOf, obj,
  pcmOf, physicsBakeOf, runMix, runPhysics, sampleAt, useBins, useFolders, type Drop,
} from './helpers.ts';

const ID = CRITERIA[12];
const bin = useBins(['deep-show', 'deep-physics']);
const folder = useFolders();
const RATE_HZ = 70;
const SPAN = 2;
const DROPS: Drop[] = Array.from({ length: 9 }, (_, k) => ({ id: `drop${k}`, material: k % 2 ? 'metal' : 'paper', at: [k - 4, 0, 0], height: 0.16 + 0.11 * k }));

function checkSampleAccuracy(left: ArrayLike<number>, right: ArrayLike<number>, offsets: readonly number[]): string[] {
  const failures: string[] = [];
  let mismatch = -1;
  for (let i = 0; i < Math.max(left.length, right.length) && mismatch < 0; i++) if ((left[i] ?? 0) !== (right[i] ?? 0)) mismatch = i;
  if (mismatch >= 0) failures.push(`Content of left and right channels match: they differ at sample ${mismatch}`);
  let impulses = 0;
  let bad = 0;
  for (let i = 0; i < left.length; i++) {
    if (left[i] === 0) continue;
    impulses++;
    if (!offsets.includes(i)) { bad++; failures.push(`Non-zero sample found at sample offset ${i}`); }
  }
  if (impulses !== offsets.length) failures.push(`Number of impulses found: ${impulses}, expected ${offsets.length}`);
  else if (bad !== 0) failures.push(`bad offset: ${bad}`);
  return failures;
}

describe(`${ID} oracle: upstream's sample-accurate scheduling, run on the hits a film plays for its world's contacts`, () => {
  it(`${ID} impulses started by nine contact occurrences of a 70 Hz world, inside and across 128-sample quanta, land on exactly their occurrence's sample and nowhere else; a mixer that starts voices per quantum is rejected`, () => {
    const evidence = folder();
    const world = dropWorld(DROPS, RATE_HZ);
    const film = filmOf({ span: SPAN, world, spawn: hitSpawn() });
    const [baked] = runPhysics(bin('deep-physics'), [{ call: 'bake', world, steps: SPAN * RATE_HZ }]);
    const offsets = hitsOf(physicsBakeOf(baked!, 'the film\'s world, baked alone').rows, FLICKS / RATE_HZ).map((h) => sampleAt(h.t));
    expect(offsets.length, 'the fixture: nine balls land once each').toBe(9);
    expect(new Set(offsets.map((o) => o % QUANTUM)).size, 'the fixture: the contacts fall at several places inside their 128-sample quanta').toBeGreaterThan(4);
    expect(offsets.every((o, i) => i === 0 || o - offsets[i - 1]! > PULSE_FRAMES), 'the fixture: no two impulses overlap').toBe(true);
    const [installed, planned] = runMix(bin('deep-show'), evidence, [installFoley(FOLEY_DIR), foleyPlanCall(film)]);
    expect(installed!['code'], `the foley pack installs: ${brief(installed, 600)}`).toBeUndefined();
    const jobs = Object.entries(obj(planned!['jobs'], 'foley_plan\'s jobs')).map(([job, request]) => doneJob(evidence, obj(request, `the request of ${job}`), () => impulse()));
    expect(VARIANTS.length * jobs.length, 'each of the two hits has twelve variants, every one upstream\'s impulse').toBe(24);
    const [, reply] = runMix(bin('deep-show'), evidence, [installFoley(FOLEY_DIR), mixCall(film, [{ from: 0, to: SPAN * FLICKS, write: true }])], { jobs });
    const mix = mixOf(reply!, 1, 'the film');
    const pcm = pcmOf(evidence, mix.segments[0]!, 'the film');
    const [left, right] = [pcm.channels[0]!, pcm.channels[1]!];
    const ours = checkSampleAccuracy(left, right, offsets);
    const moved = new Float32Array(left.length);
    offsets.forEach((s) => { const q = Math.floor(s / QUANTUM) * QUANTUM; moved[q] = moved[q]! + left[s]!; });
    const planted = checkSampleAccuracy(moved, moved, offsets);
    expect(mix.voices.map((v) => sampleAt(v.start)), 'one voice per contact, each on its occurrence\'s sample').toEqual(offsets);
    expect(ours, `upstream's check on our mix: ${ours.join(' | ')}`).toEqual([]);
    expect(planted.some((f) => f.startsWith('Non-zero sample found at sample offset')), `upstream's check rejects impulses moved to their quantum's start: ${planted.join(' | ')}`).toBe(true);
  }, TIMEOUT);
});
