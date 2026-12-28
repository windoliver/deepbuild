import { describe, it } from 'vitest';
import {
  AC, CHANNELS, FOG_BOX, fmt, fogBoxDoc, fogBoxReference, fogPointsOf, none, only, rayAt, relOff, requireMetal, runGpu, useDir, useGpu, view3dCall, writeJson,
} from './helpers.ts';

const ID = AC[1];
const bin = useGpu();
const dir = useDir();

function fogBoxFailures(): string[] {
  const out = dir();
  const points = [FOG_BOX.centrePixel, ...FOG_BOX.rays, FOG_BOX.missPixel];
  const [reply] = runGpu(bin(), out, [view3dCall({ doc: writeJson(out, 'fog-box', fogBoxDoc()), size: FOG_BOX.size, fog_points: points })]);
  const read = fogPointsOf(only(reply!, 'the fog box'), 'the fog box');
  const failures: string[] = [];
  const at = (p: [number, number]) => read.find((r) => r.at[0] === p[0] && r.at[1] === p[1]);
  const centre = at(FOG_BOX.centrePixel);
  if (!centre) return [`no fog point reported at the centre pixel (${FOG_BOX.centrePixel.join(', ')})`];
  const want = Math.exp(-0.8);
  centre.transmittance.forEach((t, c) => {
    if (!(relOff(t, want) <= 0.01)) failures.push(`the centre ray's ${CHANNELS[c]} transmittance is ${t.toFixed(5)}, not exp(-0.8) = ${want.toFixed(5)} within 1%`);
  });
  for (const p of FOG_BOX.rays) {
    const got = at(p);
    if (!got) { failures.push(`no fog point reported at (${p.join(', ')})`); continue; }
    const ref = fogBoxReference(rayAt(FOG_BOX.cam, p[0] + 0.5, p[1] + 0.5));
    got.in_scatter.forEach((v, c) => {
      if (!(relOff(v, ref.inScatter) <= 0.03)) failures.push(`pixel (${p.join(', ')}): the ${CHANNELS[c]} in-scatter is ${v.toPrecision(5)}, not the CPU single-scattering reference ${ref.inScatter.toPrecision(5)} within 3% (off ${(relOff(v, ref.inScatter) * 100).toFixed(2)}%)`);
    });
  }
  const miss = at(FOG_BOX.missPixel);
  if (!miss) failures.push(`no fog point reported at the missing ray's pixel (${FOG_BOX.missPixel.join(', ')})`);
  else {
    const lit = Math.max(...centre.in_scatter);
    if (miss.transmittance.some((t) => t < 1 - 1e-4) || miss.in_scatter.some((v) => v > 1e-6 * lit)) {
      failures.push(`the ray that misses the box (pixel ${FOG_BOX.missPixel.join(', ')}) sees fog: transmittance ${fmt(miss.transmittance)}, in-scatter ${fmt(miss.in_scatter)}`);
    }
  }
  return failures;
}

describe(`${ID} a fog box under a sun against a CPU single-scattering reference`, () => {
  it(`${ID} a 4 m box of density 0.2 per m passes exp(-0.8) through its centre within 1%, scatters within 3% of the CPU reference along 10 view rays, and a ray that misses it sees no fog`, () => {
    requireMetal();
    none(fogBoxFailures(), 'the fog box under a sun at 45°');
  }, 1_800_000);
});
