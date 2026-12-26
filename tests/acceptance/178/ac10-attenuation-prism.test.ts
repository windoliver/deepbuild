import { describe, expect, it } from 'vitest';
import { PRISM_IORS, PRISM_ROWS, PRISM_SIZE, SLAB_SIZE, prismDoc, prismGeometry, slabsDoc } from './fixtures.ts';
import {
  AC, TIMEOUT, failsNaming, finalCall, fmt, frameAt, framesOf, idsOf, linearOf, meanOver, none, pixelsOf, runFinals, sub, useDir, useGpu, writeJson,
  type Planted,
} from './helpers.ts';

const gpu = useGpu();
const dir = useDir();
const TINT = [0.5, 0.8, 1];

function prismFailures(planted?: Planted): string[] {
  const out = dir();
  const [reply] = runFinals(gpu(), out, [finalCall(writeJson(out, 'prism', prismDoc()), { path: { samples: 1024 }, size: PRISM_SIZE, store: sub(out, 'store') })], planted);
  const frame = frameAt(framesOf(reply!, 'the prism'), 0, 'the prism');
  const img = linearOf(out, frame, PRISM_SIZE, 'the prism'); const ids = idsOf(out, frame, 'the prism');
  const { columns } = prismGeometry();
  const failures: string[] = [];
  PRISM_IORS.forEach(([name, ior], c) => {
    const centres: number[] = [];
    for (let y = PRISM_ROWS[0]; y < PRISM_ROWS[1]; y++) {
      const xs = Array.from({ length: PRISM_SIZE[0] }, (_, x) => x).filter((x) => ids(x, y) === 'prism');
      if (!xs.length) continue;
      const peak = xs.reduce((best, x) => (img.at(x, y, c) > img.at(best, y, c) ? x : best), xs[0]!);
      let sum = 0; let weight = 0;
      for (let x = peak - 3; x <= peak + 3; x++) if (ids(x, y) === 'prism') { sum += (x + 0.5) * img.at(x, y, c); weight += img.at(x, y, c); }
      if (weight > 0) centres.push(sum / weight);
    }
    if (centres.length < (PRISM_ROWS[1] - PRISM_ROWS[0]) / 2) { failures.push(`prism_glass: the ${name} image of the line shows in only ${centres.length} rows`); return; }
    const seen = centres.reduce((a, b) => a + b, 0) / centres.length;
    if (!(Math.abs(seen - columns[c]!) <= 1)) failures.push(`prism_glass: the ${name} image (ior ${ior}) sits at x = ${fmt(seen)} px, the f64 trace puts it at ${fmt(columns[c]!)} px`);
  });
  return failures;
}

describe(`${AC[10]} attenuation through glass and dispersion through a prism`, () => {
  it(`${AC[10]} the 4 cm slab's pixels are [0.5, 0.8, 1] times the 2 cm slab's within 1%`, () => {
    const out = dir();
    const [reply] = runFinals(gpu(), out, [finalCall(writeJson(out, 'slabs', slabsDoc()), { path: { samples: 1024 }, size: SLAB_SIZE, store: sub(out, 'store') })]);
    const frame = frameAt(framesOf(reply!, 'the slabs'), 0, 'the slabs');
    const img = linearOf(out, frame, SLAB_SIZE, 'the slabs'); const ids = idsOf(out, frame, 'the slabs');
    const thin = pixelsOf(ids, SLAB_SIZE, 'slab_2cm', 3); const thick = pixelsOf(ids, SLAB_SIZE, 'slab_4cm', 3);
    expect(thin.length, 'the 2 cm slab covers pixels well inside its outline').toBeGreaterThan(1000);
    expect(thick.length, 'the 4 cm slab covers pixels well inside its outline').toBeGreaterThan(1000);
    const failures: string[] = [];
    TINT.forEach((t, c) => {
      const want = t * meanOver(img, thin, c); const got = meanOver(img, thick, c);
      if (!(Math.abs(got - want) <= 0.01 * want)) failures.push(`${'rgb'[c]}: the 4 cm slab reads ${fmt(got)}, ${t} × the 2 cm slab's is ${fmt(want)}`);
    });
    none(failures, 'the 4 cm slab against the 2 cm slab');
  }, TIMEOUT);

  it(`${AC[10]} the f64 trace puts the line's red and blue images at least 4 px apart, and the 60° prism places each channel's image within 1 px of it`, () => {
    const { columns } = prismGeometry();
    expect(Math.abs(columns[2]! - columns[0]!), 'the f64 trace puts the red and blue images at least 4 px apart').toBeGreaterThanOrEqual(4);
    none(prismFailures(), 'the prism against the f64 trace');
  }, TIMEOUT);

  it(`${AC[10]} planted one_ior_for_every_channel traces every channel at 1.5 and fails, naming the material`, () => {
    failsNaming(prismFailures('one_ior_for_every_channel'), ['prism_glass'], 'a final that traces every channel at ior 1.5');
  }, TIMEOUT);
});
