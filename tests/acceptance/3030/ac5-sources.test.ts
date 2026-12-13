import { describe, it } from 'vitest';
import { brief, isObject, none, sealRefusal, shipped, termsOf, useDeepShow, useScratch, writeCoefficients } from './helpers.ts';

const deepShow = useDeepShow();
const scratch = useScratch();
const RENDER_FIGURES: Record<string, number> = { 'scene3d.ao': 0.6, 'scene3d.mirror': 0.5, 'scene3d.inset_view': 0.5, 'scene3d.dof': 0.4, 'scene3d.water': 0.3 };
const PLANTED_AO = 0.9;

function sourceFailures(): string[] {
  const terms = termsOf(shipped());
  const out: string[] = [];
  for (const [name, term] of Object.entries(terms)) {
    const source = isObject(term) ? term['source'] : undefined;
    if (source !== 'measured' && source !== 'declared') out.push(`${name} says no source, measured or declared: ${brief(term, 300)}`);
  }
  for (const [pass, figure] of Object.entries(RENDER_FIGURES)) {
    const term = terms[pass];
    console.log(`AC5 ${pass}: ${brief(term, 300)}`);
    if (!isObject(term)) out.push(`the coefficients file holds no term for ${pass}`);
    else if (term['source'] !== 'declared' || term['ns_per_px'] !== figure) out.push(`${pass} is ${brief(term, 300)}, not declared at the render side's ${figure} ns a pixel`);
  }
  return out;
}

describe('AC5 every term says its source, and a declared term is the render side\'s own figure', () => {
  it('AC5 each term in the shipped costs.json is measured or declared, and ao, mirror, view inset, depth of field and water are declared at the render side\'s 0.6, 0.5, 0.5, 0.4 and 0.3 ns a pixel', () => {
    none(sourceFailures(), 'the shipped coefficients\' sources');
  });

  it('AC5 a planted costs.json whose declared scene3d.ao is 0.9 ns a pixel fails the seal, naming 0.9 and the render side\'s 0.6', () => {
    const planted = writeCoefficients(scratch(), 'costs-ao-off-figure.json', (terms) => {
      const ao = isObject(terms['scene3d.ao']) ? terms['scene3d.ao'] : {};
      terms['scene3d.ao'] = { ...ao, source: 'declared', ns_per_px: PLANTED_AO };
    });
    none(sealRefusal(deepShow(), planted, scratch(), ['scene3d.ao', String(PLANTED_AO), String(RENDER_FIGURES['scene3d.ao'])]), 'the seal of the file whose declared scene3d.ao differs from the render side\'s');
  });
});
