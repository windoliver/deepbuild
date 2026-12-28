import { describe, expect, it } from 'vitest';
import { AC, TIMEOUT, bakeNav } from './helpers.ts';
import { SPAWN_TAG, patchLevel, patchParams } from './level.ts';
import { inPatchPlan, onDeck, patchMisses, underDeck } from './tags.ts';

describe(`${AC[2]} inside tags the floor's nodes in a box from 0 to 1 m up and none of the deck's above it`, () => {
  it(`${AC[2]} the 4 × 4 m patch half under a deck 2 m up: exactly the floor's nodes in the box are tagged, those under the deck too, and none of the deck's`, async () => {
    const g = await bakeNav(patchParams(), patchLevel(), 2);
    expect(g.tagNames, 'the header lists the one tag').toEqual([SPAWN_TAG]);
    const all = g.nodes.map((_, i) => i);
    expect([all.some((i) => underDeck(g, i)), all.some((i) => onDeck(g, i) && inPatchPlan(g, i))], 'the floor under the deck and the deck above the patch both hold nodes').toEqual([true, true]);
    expect(patchMisses(g, SPAWN_TAG).map((m) => m.text), 'every node is tagged as its floor point lies in the box').toEqual([]);
  }, TIMEOUT);

  it(`${AC[2]} a planted tagger that tests the box in plan only (inside_plan_only) tags deck nodes and fails, naming one`, async () => {
    const g = await bakeNav(patchParams(), patchLevel(), 2, 'inside_plan_only');
    const deck = patchMisses(g, SPAWN_TAG).filter((m) => m.tagged && onDeck(g, m.node)).map((m) => m.text);
    expect(deck.length, `inside_plan_only fails naming a deck node: ${JSON.stringify(deck.slice(0, 3))}`).toBeGreaterThan(0);
  }, TIMEOUT);
});
