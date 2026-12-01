// Upstream: webaudio/the-audio-api/the-pannernode-interface/distance-inverse.html and
// webaudio/resources/distance-model-testing.js at commit 2f57f45d21482f94b36123dfcec77ae7ab859bc1 of web-platform-tests.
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
import { CRITERIA, TIMEOUT, hearImpulses, impulsesIn, len, toDb, useBins, useFolders, type Drop, type Found, type Hit } from './helpers.ts';

const ID = CRITERIA[13];
const bin = useBins(['deep-show', 'deep-physics']);
const folder = useFolders();
const upstreamNodes = 100;
const nodesToCreate = 9;
const maxAllowedError = 2.2720e-6;
const panner = { refDistance: 1, maxDistance: 10_000, rolloffFactor: 1 };
const distanceStep = (panner.maxDistance - panner.refDistance) / upstreamNodes;
const position = Array.from({ length: nodesToCreate }, (_, k) => distanceStep * k + panner.refDistance);
const OWN = 4;
const DROPS: Drop[] = [...position, OWN].map((z, k) => ({ id: `node${k}`, material: 'metal', at: [0, 0, z], height: 0.2 + 0.12 * k }));

function inverseDistance(x: number, y: number, z: number): number {
  const distance = Math.min(Math.sqrt(x * x + y * y + z * z), panner.maxDistance);
  return panner.refDistance / (panner.refDistance + panner.rolloffFactor * (distance - panner.refDistance));
}
const equalPowerGain = (): number => Math.SQRT1_2;
function checkDistanceResult(found: readonly Found[], unit: number, hits: readonly Hit[], offsets: readonly number[]): string[] {
  const failures: string[] = [];
  let maxError = 0;
  const impulsePositionErrors: { actual: number; expected: number }[] = [];
  found.forEach((f, impulseCount) => {
    const hit = hits[impulseCount];
    if (!hit) return;
    const expected = inverseDistance(...hit.point) * equalPowerGain();
    maxError = Math.max(maxError, Math.abs(f.left / unit - expected) / Math.abs(expected));
    if (f.sample !== offsets[impulseCount]) impulsePositionErrors.push({ actual: f.sample, expected: offsets[impulseCount]! });
  });
  if (found.length !== hits.length) failures.push(`Number of impulses: ${found.length}, expected ${hits.length}`);
  if (!(maxError <= maxAllowedError)) failures.push(`Max error in distance gains ${maxError} > ${maxAllowedError}`);
  if (impulsePositionErrors.length) failures.push(`Actual impulse positions found: ${impulsePositionErrors.map((e) => `${e.actual} for ${e.expected}`).join(', ')}`);
  return failures;
}

describe(`${ID} oracle: upstream's inverse distance model, run on hits spawned at their contact points along the camera's axis`, () => {
  it(`${ID} hits at upstream's first nine distances and at 4 m, with distance {model: inverse, ref: 1 m}, each render ref ÷ (ref + rolloff (d − ref)) of their level with no distance; 4 m plays 12.04 dB quieter; the mix with no distance is rejected`, () => {
    const lab = { drops: DROPS, floorHalf: [2, 0.1, 420] as [number, number, number], floorAt: [0, -0.1, 400] as [number, number, number] };
    const plain = hearImpulses(bin('deep-show'), bin('deep-physics'), folder(), lab);
    const heard = hearImpulses(bin('deep-show'), bin('deep-physics'), folder(), { ...lab, spawn: { distance: { model: 'inverse', ref: panner.refDistance } } });
    expect(heard.hits.map((h) => Math.round(len(h.point) * 100) / 100), 'the fixture: the hits come in upstream\'s order of distances, then at 4 m').toEqual([...position, OWN].map((d) => Math.round(d * 100) / 100));
    const [flat, found] = [impulsesIn(plain.pcm), impulsesIn(heard.pcm)];
    expect(flat.length, 'with no distance each hit sounds').toBe(DROPS.length);
    const unit = flat[0]!.left / equalPowerGain();
    const ours = checkDistanceResult(found, unit, heard.hits, heard.offsets);
    const unattenuated = checkDistanceResult(flat, unit, plain.hits, plain.offsets);
    expect(ours, `upstream's check on our mix: ${ours.join(' | ')}`).toEqual([]);
    expect(Math.abs(toDb(found[nodesToCreate]!.left / flat[nodesToCreate]!.left) + 12.04), 'the hit at 4 m plays 12.04 dB quieter than with no distance').toBeLessThanOrEqual(0.01);
    expect(unattenuated.some((f) => f.startsWith('Max error in distance gains')), `upstream's check rejects the mix with no distance: ${unattenuated.join(' | ')}`).toBe(true);
  }, TIMEOUT);
});
