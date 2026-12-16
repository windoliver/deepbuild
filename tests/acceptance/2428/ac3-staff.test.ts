import { describe, expect, it } from 'vitest';
import { hero50, wizard } from './fixtures.ts';
import { AC, PLANTS, castHolds, castHoldsPlanted, naming, pngOf, show } from './helpers.ts';

const sprites = (): Record<string, Buffer> => ({ hero: pngOf(hero50()), wizard: pngOf(wizard()) });
const input = { reference: 'hero', heights: { wizard: 1 } };

describe(`${AC[3]} a figure whose staff stands 12 rows above its head`, () => {
  it(`${AC[3]} castHolds reads the wizard's height as its head's, 50 rows, not the staff's 62, and passes it at heights {wizard: 1}`, async () => {
    const c = await castHolds(sprites(), input);
    expect({ failures: c.failures, wizard: c.cast['wizard']?.height, hero: c.cast['hero']?.height }, `castHolds reads the head's height: ${show(c)}`).toEqual({ failures: [], wizard: 50, hero: 50 });
  });

  it(`${AC[3]} planted ${PLANTS.box} reads the box, 62 rows, and fails the wizard with sprite.cast_height naming it`, () => {
    const c = castHoldsPlanted(PLANTS.box, sprites(), input);
    expect(naming(c.failures, 'sprite.cast_height', 'wizard'), `the planted check fails naming the wizard: ${c.failures.join(' | ') || 'none'}`).not.toEqual([]);
  });
});
