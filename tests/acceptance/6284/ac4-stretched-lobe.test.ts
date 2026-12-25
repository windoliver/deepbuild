import { describe, it } from 'vitest';
import { TIMEOUT, failsNaming, none, useDir, useGpu } from '../2773/helpers.ts';
import { AC } from './helpers.ts';
import { ROUND, STRETCHED, albedoFailures, drawDirections, integratePdfs, nameOf, pdfFailures, type Case } from './stretched-lobe.ts';

const gpu = useGpu();
const dir = useDir();
const VIEWS = [0, 45, 80];
const CASES: Case[] = [0.05, 0.3, 1].flatMap((roughness) => VIEWS.map((view) => ({ roughness, view })));
const LEAST_P = 0.01 / 54;

describe(`${AC[4]} the specular lobe stretched by anisotropy 0.9, turned 30° from the view`, () => {
  it(`${AC[4]} at roughness 0.05, 0.3 and 1 and view 0°, 45° and 80° its draws pass Pearson χ² against its pdf at p ≥ 0.01 ÷ 54, and its mean f·cos ÷ pdf is its f64 albedo within 4 standard errors`, () => {
    const out = dir();
    const drawn = drawDirections(gpu(), out, CASES, STRETCHED);
    const integrated = integratePdfs(gpu(), out, CASES, STRETCHED, drawn);
    none(CASES.flatMap((c, k) => [...pdfFailures(c, drawn[k]!, integrated[k]!, LEAST_P), ...albedoFailures(c, drawn[k]!, integrated[k]!)]), 'the stretched lobe\'s sampler');
  }, TIMEOUT);

  it(`${AC[4]} the same draws judged by the round lobe's pdf fail χ² at every view, naming the lobe, the view and the roughness`, () => {
    const out = dir(); const cases = CASES.filter((c) => c.roughness === 0.3);
    const drawn = drawDirections(gpu(), out, cases, STRETCHED).map((d) => ({ ...d, fcos: new Float64Array(d.fcos.length) }));
    const integrated = integratePdfs(gpu(), out, cases, ROUND, drawn);
    const failures = cases.flatMap((c, k) => pdfFailures(c, drawn[k]!, integrated[k]!, LEAST_P));
    for (const c of cases) failsNaming(failures, `${nameOf(c)} fails χ²`, 'a sampler that stretches and reports the round lobe\'s pdf');
  }, TIMEOUT);
});
