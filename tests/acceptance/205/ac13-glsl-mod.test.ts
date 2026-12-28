import { describe, expect, it } from 'vitest';
import { AC, TIMEOUT, answered, assetsOf, channel, checkCall, referenceOf, requireGpu, runGpu, shown, sourcePass, useBin, useDir, writeAsset, type Planted } from './helpers.ts';
import { MOD_CONSTANT_LINE, MOD_GLSL, MOD_LINE, modInputs } from './fixtures.ts';

const gpu = useBin('deep-gpu');
const dir = useDir();
const WIDTH = 1200;
const CASES = 1000;

function modFailures(planted?: Planted): string[] {
  const out = dir();
  const source = writeAsset(out, MOD_GLSL, 'glsl');
  const reply = answered(runGpu(gpu(), out, [checkCall(sourcePass('glsl-mod', {}, source, 'glsl'), { assets: assetsOf(source), reference: { size: [WIDTH, 1] } })], planted)[0], 'the mod source');
  if (reply['outcome'] !== 'accepted') return [`the mod source is ${String(reply['outcome'])}: ${shown(reply['issues'], 600)}`];
  const im = referenceOf(out, reply, 'the mod source');
  const failures: string[] = [];
  const k = channel(im, 0, 0, 1);
  if (k !== 2) failures.push(`line ${MOD_CONSTANT_LINE}: mod(-1.0, 3.0) lowers to ${k}, not 2.0`);
  let checked = 0;
  const wrong: string[] = [];
  for (let px = 0; px < WIDTH && checked < CASES; px++) {
    const { x, y } = modInputs(px);
    const q = x / y;
    if (Math.abs(q - Math.round(q)) < 1e-3) continue;
    checked++;
    if (channel(im, px, 0, 2) !== Math.fround(x)) { wrong.push(`pixel ${px}: x reads ${channel(im, px, 0, 2)}, the seeded input is ${x}`); continue; }
    const want = x - y * Math.floor(q);
    const got = channel(im, px, 0, 0);
    if (!(Math.abs(got - want) <= 1e-6)) wrong.push(`pixel ${px}: mod(${x}, ${y}) is ${got}, the f64 reference ${want}`);
  }
  if (checked < CASES) failures.push(`only ${checked} of the ${WIDTH} seeded inputs are clear of a whole quotient`);
  if (wrong.length) failures.push(`line ${MOD_LINE}: mod(x, y) misses x − y·floor(x ÷ y) by more than 1e-6 at ${wrong.length} of ${checked} seeded inputs, first ${wrong[0]}`);
  return failures;
}

describe(`${AC[13]} GLSL semantics are kept`, () => {
  it(`${AC[13]} mod(-1.0, 3.0) lowers to 2.0, and mod(x, y) is x − y·floor(x ÷ y) at 1,000 seeded inputs within 1e-6 of an f64 reference`, () => {
    requireGpu();
    const failures = modFailures();
    expect(failures, failures.join('\n')).toEqual([]);
  }, TIMEOUT);

  it(`${AC[13]} the planted lowering glsl_mod_as_rem, which lowers mod to WGSL's %, returns −1.0 and fails, naming the line`, () => {
    requireGpu();
    const failures = modFailures('glsl_mod_as_rem');
    expect(failures.length, 'the planted lowering glsl_mod_as_rem fails the check, but the check found nothing wrong').toBeGreaterThan(0);
    expect(failures.some((f) => f.startsWith(`line ${MOD_CONSTANT_LINE}: mod(-1.0, 3.0) lowers to -1`)), `a failure names line ${MOD_CONSTANT_LINE}, where mod(-1.0, 3.0) gives −1:\n${failures.join('\n')}`).toBe(true);
  }, TIMEOUT);
});
