import { describe, it } from 'vitest';
import {
  AC, CHANNELS, CLOUD, cloudSunsetDoc, cloudUpDoc, fmt, fogPointsOf, luminance, none, only, rayAt, relOff, requireMetal, runGpu, useDir, useGpu, view3dCall,
  writeJson,
} from './helpers.ts';

const ID = AC[3];
const bin = useGpu();
const dir = useDir();

describe(`${ID} a cloud layer from 1,500 m to 1,800 m`, () => {
  it(`${ID} at coverage 1 with no noise and density 0.005 per m it passes exp(-1.5) of the sun straight down within 2% at the default step count`, () => {
    requireMetal();
    const out = dir();
    const { size, cam } = CLOUD.up;
    const centre: [number, number] = [(size[0] - 1) / 2, (size[1] - 1) / 2];
    const [reply] = runGpu(bin(), out, [view3dCall({ doc: writeJson(out, 'overhead', cloudUpDoc()), size, fog_points: [centre] })]);
    const [point] = fogPointsOf(only(reply!, 'the layer overhead'), 'the layer overhead');
    const up = rayAt(cam, centre[0] + 0.5, centre[1] + 0.5)[1];
    const want = Math.exp(-(CLOUD.density * (CLOUD.top - CLOUD.bottom)) / up);
    const failures: string[] = [];
    point!.transmittance.forEach((t, c) => {
      if (!(relOff(t, want) <= 0.02)) failures.push(`the ${CHANNELS[c]} transmittance straight up through the layer is ${t.toFixed(5)}, not exp(-1.5) = ${want.toFixed(5)} within 2%`);
    });
    none(failures, 'the sun straight down through the layer');
  }, 1_800_000);

  it(`${ID} at sunset its sunlit top is at least twice as bright as its base`, () => {
    requireMetal();
    const out = dir();
    const { size } = CLOUD.sunset;
    const centre: [number, number] = [(size[0] - 1) / 2, (size[1] - 1) / 2];
    const [above, below] = runGpu(bin(), out, (['above', 'below'] as const).map((from) =>
      view3dCall({ doc: writeJson(out, `sunset-${from}`, cloudSunsetDoc(from)), size, fog_points: [centre] })));
    const [top] = fogPointsOf(only(above!, 'the layer from above'), 'the layer from above');
    const [base] = fogPointsOf(only(below!, 'the layer from below'), 'the layer from below');
    const t = luminance(top!.in_scatter); const b = luminance(base!.in_scatter);
    const failures = t > 0 && t >= 2 * b ? [] : [`the sunlit top's in-scatter (${fmt(top!.in_scatter)}, luminance ${t.toPrecision(5)}) is not at least twice its base's (${fmt(base!.in_scatter)}, luminance ${b.toPrecision(5)})`];
    none(failures, 'the layer at sunset');
  }, 1_800_000);
});
