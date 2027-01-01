import { expect, it } from 'vitest';
import { nicheDoc, view3d } from './niche.ts';
import { AC, TIMEOUT, failsNaming, lightOf, none, obj, runGpu, sdfsFor, shown, useDir, useGpu, writeJson, type Planted } from './helpers.ts';

const gpu = useGpu();
const dir = useDir();
const REFUSALS = ['BLOCKED', 'INVALID', 'INCONCLUSIVE'];

function refusalProblems(planted?: Planted): string[] {
  const out = dir();
  const store = `${out}/goldens`;
  const doc = writeJson(out, 'niche', nicheDoc('sdf_fallback', false));
  const sdfs = sdfsFor(gpu(), out, doc);
  const drawn = view3d(doc, sdfs, { from: 0, frames: 1 }, [0]);
  const [raysFrame, blessed, same] = runGpu(gpu(), out, 'rays', [
    drawn,
    { call: 'decide', via: 'you', store, decision: { bless: { fixture: 'niche', view3d: drawn } } },
    { call: 'golden', store, fixture: 'niche', view3d: drawn },
  ]);
  expect(lightOf(raysFrame!, 'the niche drawn with rays'), 'the golden is blessed from a frame drawn with rays').toBe('rays');
  expect(obj(blessed, 'decide')['outcome'], `your decision blesses the rays frame: ${shown(blessed)}`).toBe('decided');
  expect(obj(same, 'golden')['verdict'], `a rays frame against its own rays golden passes, so the check refuses only across lights: ${shown(same)}`).toBe('PASS');
  const [fallbackFrame, perceptual, hashed] = runGpu(gpu(), out, 'withheld', [
    drawn,
    { call: 'golden', store, fixture: 'niche', view3d: drawn },
    { call: 'golden', store, fixture: 'niche', view3d: drawn, oracle: 'hash' },
  ], planted);
  const problems: string[] = [];
  const light = lightOf(fallbackFrame!, 'the niche with ray queries withheld');
  if (light !== 'sdf_fallback') problems.push(`receipt: the niche with ray queries withheld reads light ${JSON.stringify(light)}, not "sdf_fallback"`);
  for (const [reply, oracle] of [[perceptual!, 'perceptual'], [hashed!, 'hash']] as const) {
    const r = obj(reply, `golden (${oracle})`);
    const text = JSON.stringify(r);
    const refused = r['outcome'] === 'refused' || REFUSALS.includes(String(r['verdict']));
    if (!refused) problems.push(`golden: the ${oracle} comparison of an sdf_fallback frame with a rays golden reads ${shown(r['verdict'] ?? r['outcome'])}, not a refusal: ${shown(r)}`);
    else if (!text.includes('sdf_fallback') || !text.includes('rays')) problems.push(`golden: the ${oracle} refusal does not name both lights, sdf_fallback and rays: ${shown(r)}`);
  }
  return problems;
}

it(`${AC[3]} comparing a light: sdf_fallback frame with a light: rays golden is refused, naming both lights, by the perceptual and the hash oracle`, () => {
  none(refusalProblems(), 'an sdf_fallback frame against a rays golden');
}, TIMEOUT);

it(`${AC[4]} the planted fallback that leaves light: sdf_fallback out of the frame key and receipt fails criterion 3's check`, () => {
  failsNaming(refusalProblems('sdf_fallback_omits_light'), ['golden', 'receipt'], 'sdf_fallback_omits_light');
}, TIMEOUT);
