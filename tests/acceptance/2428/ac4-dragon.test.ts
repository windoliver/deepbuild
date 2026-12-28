import { describe, expect, it } from 'vitest';
import { dragonOf, hero50, imp50 } from './fixtures.ts';
import { AC, heightsRead, naming, none, passesCast, pngOf, show, spriteCast } from './helpers.ts';

const DRAGON = { reference: 'hero', heights: { dragon: [1.8, 2.2] } };

describe(`${AC[4]} a dragon given [1.8, 2.2], and a sprite given no height`, () => {
  it(`${AC[4]} the dragon of 100 rows beside the hero of 50 passes at [1.8, 2.2], and the dragon of 75 fails with sprite.cast_height naming dragon, 75, 50 and 1.50`, async () => {
    const twice = await spriteCast({ hero: pngOf(hero50()), dragon: pngOf(dragonOf(100)) }, DRAGON);
    passesCast(twice, 'the dragon at 2.0');
    none(heightsRead(twice, { hero: 50, dragon: 100 }), 'the heights sprite.cast reads');
    const half = await spriteCast({ hero: pngOf(hero50()), dragon: pngOf(dragonOf(75)) }, DRAGON);
    expect(half.outcome, `sprite.cast doesn't pass the dragon at 1.5: ${show(half.raw)}`).not.toBe('passed');
    expect(naming(half.messages, 'sprite.cast_height', 'dragon', '75', '50', '1.50'), `a failure starts with sprite.cast_height and names dragon, 75, 50 and 1.50: ${half.messages.join(' | ') || 'none'}`).not.toEqual([]);
  });

  it(`${AC[4]} the imp the input gives no height is refused, naming it, and the check never passes, though it stands as tall as the hero`, async () => {
    const c = await spriteCast({ hero: pngOf(hero50()), dragon: pngOf(dragonOf(100)), imp: pngOf(imp50()) }, DRAGON);
    expect(c.outcome, `sprite.cast never passes a sprite with no height: ${show(c.raw)}`).not.toBe('passed');
    expect(c.messages.filter((m) => /(?<![\w.])imp(?!\w)/.test(m)), `a failure names the imp: ${c.messages.join(' | ') || 'none'}`).not.toEqual([]);
  });
});
