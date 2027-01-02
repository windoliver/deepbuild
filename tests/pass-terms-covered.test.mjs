import assert from 'node:assert/strict';
import test from 'node:test';
import { coveredTerm, pairedReadings } from '../benchmarks/pass-terms.mjs';

const PX = 1920 * 1080;
const CHARGED_NS = 400_000;
const RATE = 0.0991;
const DEPTHS = [1, 2, 4, 8];
const ROUNDS = 5;

const pairsFrom = ({ rate = RATE, charged = CHARGED_NS, drift = () => 0, noise = () => 0 }) => {
  const pairs = [];
  let slot = 0;
  for (let round = 0; round < ROUNDS; round++) {
    for (const depth of DEPTHS) {
      const bare_ns = 2_700_000 + drift(slot);
      const frame_ns = bare_ns + charged + rate * depth * PX + noise(depth, round);
      pairs.push({ depth, round, bare_ns, frame_ns });
      slot++;
    }
  }
  return pairs;
};

test('a bare frame that drifts 0.78 ms between depths and rounds does not move the rate read from its pairs', () => {
  const pairs = pairsFrom({ drift: (slot) => ((slot * 7) % 5) * 195_000 });
  const rate = coveredTerm('effects.particles', pairedReadings(pairs, CHARGED_NS, PX));
  assert.ok(Math.abs(rate / RATE - 1) < 0.01, `rate ${rate}, planted ${RATE}`);
});

test('each depth keeps every pair\'s bare and covered time beside its median drop and spread', () => {
  const readings = pairedReadings(pairsFrom({}), CHARGED_NS, PX);
  assert.deepEqual(readings.map((r) => r.depth), DEPTHS);
  for (const r of readings) {
    assert.equal(r.pairs.length, ROUNDS);
    assert.ok(r.pairs.every((p) => p.bare_ns > 0 && p.frame_ns > p.bare_ns));
    assert.equal(r.spread_ns, 0);
    assert.ok(Math.abs(r.ns_past_terms - RATE * r.depth * PX) < 1);
  }
});

test('mac5876am\'s drops past the terms, 594, 303, 262 and 649 us at depths 1, 2, 4 and 8, are refused as out of line with any one rate', () => {
  const past = { 1: 594_000, 2: 303_000, 4: 262_000, 8: 649_000 };
  const pairs = pairsFrom({ rate: 0, noise: (depth) => past[depth] });
  assert.throws(() => coveredTerm('effects.particles', pairedReadings(pairs, CHARGED_NS, PX)), /not in line/);
});

test('a depth whose pair drops spread past a quarter of their median and past 60 us is refused, whatever the rate', () => {
  const pairs = pairsFrom({ noise: (depth, round) => (depth === 4 && round === 2 ? 300_000 : depth === 4 && round === 3 ? -300_000 : 0) });
  assert.throws(() => coveredTerm('effects.particles', pairedReadings(pairs, CHARGED_NS, PX)), /spread/);
});

test('a depth 1 reading 55 us off the fitted rate, past a quarter of its 205 us, passes on the 60 us floor, and 80 us off does not', () => {
  const off = (us) => pairsFrom({ noise: (depth) => (depth === 1 ? us * 1000 : 0) });
  assert.ok(coveredTerm('effects.particles', pairedReadings(off(55), CHARGED_NS, PX)) > 0);
  assert.throws(() => coveredTerm('effects.particles', pairedReadings(off(80), CHARGED_NS, PX)), /not in line/);
});

test('a depth whose 200 us drops spread 55 us, past a quarter of their median, passes on the 60 us floor, and 80 us does not', () => {
  const spread = (us) => pairsFrom({ rate: 200_000 / PX, charged: 0, noise: (depth, round) => (depth === 1 && round < 2 ? (round === 0 ? 1 : -1) * us * 500 : 0) });
  assert.ok(coveredTerm('effects.particles', pairedReadings(spread(55), 0, PX)) > 0);
  assert.throws(() => coveredTerm('effects.particles', pairedReadings(spread(80), 0, PX)), /spread/);
});
