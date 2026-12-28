import { describe, expect, it } from 'vitest';
import { hero50, mage62 } from './fixtures.ts';
import { AC, heightsRead, naming, none, passesCast, pngOf, show, spriteCast } from './helpers.ts';

describe(`${AC[2]} a mage 62 rows tall beside a hero of 50`, () => {
  const sprites = { hero: pngOf(hero50()), mage: pngOf(mage62()) };

  it(`${AC[2]} with heights {mage: 1} sprite.cast fails with sprite.cast_height naming mage, 62, 50 and 1.24, and with heights {mage: [1.2, 1.3]} it passes`, async () => {
    const one = await spriteCast(sprites, { reference: 'hero', heights: { mage: 1 } });
    expect(one.outcome, `sprite.cast doesn't pass the mage of 62 rows at 1: ${show(one.raw)}`).not.toBe('passed');
    expect(naming(one.messages, 'sprite.cast_height', 'mage', '62', '50', '1.24'), `a failure starts with sprite.cast_height and names mage, 62, 50 and 1.24: ${one.messages.join(' | ') || 'none'}`).not.toEqual([]);
    none(heightsRead(one, { hero: 50, mage: 62 }), 'the heights sprite.cast reads');
    passesCast(await spriteCast(sprites, { reference: 'hero', heights: { mage: [1.2, 1.3] } }), 'the mage of 62 rows at [1.2, 1.3]');
  });
});
