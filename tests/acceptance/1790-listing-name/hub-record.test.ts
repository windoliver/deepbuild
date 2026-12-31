import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { JsonObject, JsonValue } from '../138/helpers.ts';
import { imageOfOneMib, put } from '../1790/fixture.ts';
import { aboutDoc, events, patched, t26, useWorld } from '../1721/helpers.ts';
import { deepShow } from '../806/helpers.ts';
import { CLEAN, TIMEOUT, hashesListed, listingNamedBy, listingsHeld, setOp, useShows } from './helpers.ts';

const shows = useShows([CLEAN]);
const world = useWorld('first');

const PICTURE = 'picture';
const boardOf = (sha: string): JsonObject => ({
  format: 1, profile: 'board', title: 'One picture', description: 'One picture whose revisions the hub records.', size: [320, 240],
  requires: { modules: { marks2d: '^1' } },
  items: { [PICTURE]: { id: PICTURE, name: 'Picture', kind: 'image@1', order: 'a0', params: { asset: sha, box: [8, 8, 64, 64], fit: 'fill', alt: 'A noise picture' } } },
});

describe('the doc.patched events a running hub records', () => {
  it('Scope, and part of criterion 4: a whole revision names its listing, a patch that changes only a value names the same one and writes none, and a patch that swaps the picture names one that holds the new picture', async () => {
    shows.bin(CLEAN);
    const { home, hub, sessions: [session] } = world();
    const store = join(t26.rootOf(home), 'evidence');
    const [first, second] = [put(store, imageOfOneMib(1)), put(store, imageOfOneMib(2))];
    const doc = t26.ulid();
    const { reply } = await deepShow(session!.stand, { doc, document: boardOf(first), include: ['issues'] });
    expect([reply['outcome'], reply['rev']], `the whole revision is presented: ${JSON.stringify(reply).slice(0, 1500)}`).toEqual(['presented', 1]);
    await patched(session!, doc, 1, [setOp(PICTURE, 'params/box', [16, 8, 64, 64])], 2);
    const heldAfterValue = listingsHeld(store);
    await patched(session!, doc, 2, [setOp(PICTURE, 'params/asset', second)], 3);

    const recorded = aboutDoc(await events(hub), doc).filter((e) => e.kind === 'doc.patched');
    expect(recorded.map((e) => e.data.rev), 'the record holds one doc.patched event per revision').toEqual([1, 2, 3]);
    const [whole, value, swap] = recorded.map((e) => listingNamedBy(store, { rev: Number(e.data.rev), body: e as unknown as JsonValue }));
    expect(hashesListed(store, whole!), 'revision 1\'s listing holds the first picture').toContain(first);
    expect(value, 'the value patch names the listing of the revision before it').toBe(whole);
    expect(heldAfterValue, 'the value patch writes no listing').toEqual([whole]);
    expect(hashesListed(store, swap!), 'the swap\'s listing holds the second picture').toContain(second);
  }, TIMEOUT);
});
