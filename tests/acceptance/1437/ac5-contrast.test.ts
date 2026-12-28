import { describe, expect, it } from 'vitest';
import { AC, APPEARANCES, FLOOR, LAMP_POSITIONS, MATERIALS, SURFACES, TIMEOUT, device, litFixture, lowest, replica, role, textId, textRect, useBuild, type Appearance, type Plant } from './helpers.ts';

const bin = useBuild('replica');

function findings(appearance: Appearance, plant?: Plant): string[] {
  const fx = litFixture();
  const drawn = replica(bin(), fx, { appearance, pointer: LAMP_POSITIONS, omitText: MATERIALS.map(textId), ...(plant ? { plant } : {}) });
  expect(drawn.pngs.length, 'one frame per lamp position').toBe(60);
  const ink = role('ink_secondary', appearance);
  const out: string[] = [];
  drawn.pngs.forEach((png, k) => {
    for (const m of MATERIALS) {
      const ratio = lowest(png, device(textRect(SURFACES[m]), fx['scale'] as number), ink);
      if (ratio < FLOOR.ink_secondary) out.push(`lamp position ${k} (${LAMP_POSITIONS[k]!.join(', ')}), ${m}: ratio ${ratio.toFixed(2)} under the secondary ink's floor of ${FLOOR.ink_secondary}`);
    }
  });
  return out;
}

describe(`AC5 ${AC[5]} text over lit surfaces keeps its contrast floor`, () => {
  it.each(APPEARANCES.map((a) => [a]))(`AC5 ${AC[5]} in %s, the secondary ink over metal, plastic, glass and paper keeps 4.5:1 at each of 60 lamp positions`, (appearance) => {
    expect(findings(appearance), 'lamp positions where text over a lit surface is under its floor').toEqual([]);
  }, TIMEOUT);

  it(`AC5 ${AC[5]} a planted material that breaks the floor (DEEP_CHROME_PLANT=glaring_metal) fails, naming the ratio`, () => {
    const found = findings('dark', 'glaring_metal');
    expect(found.length, 'the planted material fails the same check').toBeGreaterThan(0);
    expect(found[0], 'the first finding names the lamp position, the material and the ratio').toMatch(/^lamp position \d+ \(\d+, \d+\), metal: ratio \d+\.\d\d under/);
  }, TIMEOUT);
});
