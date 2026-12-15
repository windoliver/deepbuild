import { describe, it } from 'vitest';
import { EFFECTS_FIVE, THIRTEEN, brief, isObject, none, pricesSomething, sealRefusal, sealedRegistry, sealedTerms, useDeepShow, useScratch, writeCoefficients, type JsonObject } from './helpers.ts';

const deepShow = useDeepShow();
const scratch = useScratch();

function passesWithoutATerm(registry: JsonObject): string[] {
  const passes = isObject(registry['passes']) ? registry['passes'] : {};
  const registered = Object.entries(passes).filter(([, p]) => isObject(p) && (p['module'] === 'scene3d' || p['module'] === 'effects')).map(([name]) => name);
  console.log(`AC1 the build registers ${registered.length} scene3d and effects passes: ${registered.join(', ')}`);
  const out: string[] = [];
  for (const name of [...THIRTEEN, ...EFFECTS_FIVE]) if (!registered.includes(name)) out.push(`the registry lists no pass ${name}: ${brief(Object.keys(passes), 3000)}`);
  for (const name of registered) if (!pricesSomething(sealedTerms(registry, name))) out.push(`${name} seals with no term: ${brief(sealedTerms(registry, name))}`);
  return out;
}

describe('AC1 the shipped build seals with a term for each scene3d and effects pass', () => {
  it('AC1 deep-show seals the shipped coefficients and its registry prices every scene3d and effects pass it registers', () => {
    none(passesWithoutATerm(sealedRegistry(deepShow(), null, scratch())), 'the passes the shipped build seals with no term');
  });

  it('AC1 a planted costs.json with scene3d.mirror removed fails the seal, naming scene3d.mirror', () => {
    const planted = writeCoefficients(scratch(), 'costs-without-mirror.json', (terms) => { delete terms['scene3d.mirror']; });
    none(sealRefusal(deepShow(), planted, scratch(), ['scene3d.mirror']), 'the seal of the file with scene3d.mirror removed');
  });
});
