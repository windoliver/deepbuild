// Upstream: webaudio/the-audio-api/the-pannernode-interface/panner-equalpower.html and
// webaudio/resources/panner-model-testing.js at commit 2f57f45d21482f94b36123dfcec77ae7ab859bc1 of web-platform-tests.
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
import { CRITERIA, TIMEOUT, hearImpulses, impulsesIn, useBins, useFolders, type Drop, type Found } from './helpers.ts';

const ID = CRITERIA[13];
const bin = useBins(['deep-show', 'deep-physics']);
const folder = useFolders();
const nodesToCreate = 9;
const maxAllowedError = 1.1597e-6;
const angleStep = Math.PI / (nodesToCreate - 1);
const position = Array.from({ length: nodesToCreate }, (_, k) => ({ angle: angleStep * k, x: Math.cos(angleStep * k), z: Math.sin(angleStep * k) }));
const DROPS: Drop[] = position.map((p, k) => ({ id: `node${k}`, material: 'metal', at: [p.x, 0, p.z], height: 0.2 + 0.12 * k }));

const angleToAzimuth = (angle: number): number => 90 - (angle * 180) / Math.PI;
function equalPowerGain(angle: number): { left: number; right: number } {
  const panPosition = (angleToAzimuth(angle) + 90) / 180;
  return { left: Math.cos(0.5 * Math.PI * panPosition), right: Math.sin(0.5 * Math.PI * panPosition) };
}
function checkResult(found: readonly Found[], unit: number, offsets: readonly number[]): string[] {
  const failures: string[] = [];
  let maxErrorL = 0;
  let maxErrorR = 0;
  const timeErrors: { actual: number; expected: number }[] = [];
  found.forEach((f, impulseCount) => {
    if (impulseCount >= nodesToCreate) return;
    const expected = equalPowerGain(position[impulseCount]!.angle);
    maxErrorL = Math.max(maxErrorL, Math.abs(f.left / unit - expected.left));
    maxErrorR = Math.max(maxErrorR, Math.abs(f.right / unit - expected.right));
    if (f.sample !== offsets[impulseCount]) timeErrors.push({ actual: f.sample, expected: offsets[impulseCount]! });
  });
  if (found.length !== nodesToCreate) failures.push(`Number of impulses found: ${found.length}, expected ${nodesToCreate}`);
  if (timeErrors.length) failures.push(`Offsets of impulses at the wrong position: ${timeErrors.map((e) => `${e.actual} for ${e.expected}`).join(', ')}`);
  if (!(maxErrorL <= maxAllowedError)) failures.push(`Left-channel gain error ${maxErrorL} > ${maxAllowedError}`);
  if (!(maxErrorR <= maxAllowedError)) failures.push(`Right-channel gain error ${maxErrorR} > ${maxAllowedError}`);
  return failures;
}

describe(`${ID} oracle: upstream's equal-power panner, run on hits spawned at their contact points about the camera`, () => {
  it(`${ID} nine hits on a semicircle at unit distance, from full right to full left, each render the equal-power gains of their azimuth on their occurrence's sample; a mix with its channels swapped is rejected`, () => {
    const heard = hearImpulses(bin('deep-show'), bin('deep-physics'), folder(), { drops: DROPS });
    expect(heard.hits.map((h) => [Math.round(h.point[0] * 1e4), Math.round(h.point[2] * 1e4)]), 'the fixture: the hits come in the order of upstream\'s positions, each at its (cos, sin)').toEqual(position.map((p) => [Math.round(p.x * 1e4), Math.round(p.z * 1e4)]));
    const found = impulsesIn(heard.pcm);
    expect(found.length, 'the mix holds impulses').toBeGreaterThan(0);
    const unit = Math.hypot(found[0]!.left, found[0]!.right);
    const ours = checkResult(found, unit, heard.offsets);
    const swapped = checkResult(found.map((f) => ({ ...f, left: f.right, right: f.left })), unit, heard.offsets);
    expect(Math.abs(found[0]!.left / unit), 'the source at 90°, full right, lands wholly in the right channel').toBeLessThanOrEqual(maxAllowedError);
    expect(ours, `upstream's check on our mix: ${ours.join(' | ')}`).toEqual([]);
    expect(swapped.some((f) => f.startsWith('Left-channel gain error')), `upstream's check rejects the mix with its channels swapped: ${swapped.join(' | ')}`).toBe(true);
  }, TIMEOUT);
});
