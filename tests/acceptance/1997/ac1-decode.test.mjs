import assert from 'node:assert/strict';
import test from 'node:test';
import { blocked, probe } from './drive.mjs';
import { decodeMismatches, edgeProblems, roundTripProblems } from './judges.mjs';

const AC = 'AC1 #1997.ef6987a4';
const TIMEOUT = 90 * 60_000;

const none = (problems, what) => assert.equal(problems.length, 0, `${what}:\n  ${problems.join('\n  ')}`);

test(`${AC} each sRGB decode in deep-canvas-scene3d returns the core's value for all 256 codes, bit for bit`, { timeout: TIMEOUT }, async () => {
  const { decode } = (await probe('table')).json;
  none(decode.errors, 'the decode sites refused a code');
  none(decodeMismatches(decode.core, decode.sites), 'a decode site differs from the core');
});

test(`${AC} decode of 0.04045 equals 0.04045 / 12.92 within 1e-12 from both branches`, { timeout: TIMEOUT }, async () => {
  none(edgeProblems((await probe('table')).json.decode.edge), 'the branches at 0.04045');
});

test(`${AC} encode(decode(c)) × 255 rounds to c for all 256 codes, for the core and each decode site`, { timeout: TIMEOUT }, async () => {
  none(roundTripProblems((await probe('table')).json.decode.encoded), 'the round trip');
});

test(`${AC} deep-codecs' map decode and encode give the core's mip for every code, after rounding to u8`, { timeout: TIMEOUT }, async () => {
  const { rows, errors } = (await probe('codecs')).json;
  none(errors, 'maps::ready refused a map');
  const off = rows.filter((r) => r.mip !== r.core).map((r) => `deep_codecs::maps mip of codes ${r.codes} is ${r.mip}, the core's is ${r.core}`);
  none(off, 'the codec decode and encode differ from the core');
});

test(`${AC} the GPU layer's golden.rs decode returns the core's value for all 256 codes`, () => {
  blocked('crates/deep-gpu-layer/src/golden.rs srgb_to_linear is private to the deep-gpu binary and no call of deep-gpu returns its value per code (README: Readings, R2)');
});

test(`${AC} a planted decode by a plain 2.2 power differs at code 1 and fails, naming the function and the code`, { timeout: TIMEOUT }, async () => {
  const { decode } = (await probe('table')).json;
  const problems = decodeMismatches(decode.core, decode.planted);
  assert.ok(problems.some((p) => p.includes('planted_decode_by_plain_2_2_power') && p.includes('at code 1:')), `the judge must fail the planted decode at code 1, naming it: ${problems.join(' | ')}`);
});
