import { join } from 'node:path';
import { expect, it } from 'vitest';
import { imageOfOneMib, put, sha256Of } from '../../../tests/acceptance/1790/fixture.ts';
import { TEST_MS, aboutDoc, events, patched, restartHub, t26, useWorld, type JsonObject } from '../../../tests/acceptance/1721/helpers.ts';
import { deepShow } from '../../../tests/acceptance/806/helpers.ts';

const world = useWorld('first');

const boardWith = (sha256: string): JsonObject => ({
  format: 1, profile: 'board', title: 'One asset', description: 'One asset whose bytes arrive after the board is shown.', size: [320, 200],
  assets: { image: { sha256, license: { id: 'cc0', terms: 'CC0 1.0', shareable: true, credit: 'a hub test' } } },
  items: { card: { id: 'card', kind: 'rect@1', name: 'Card', order: 'a0', params: { box: [0, 0, 40, 40], paint: { fill: { role: 'ink' } } } } },
});

it('a revision recorded twice opens after a restart with the listing its later event names', async () => {
  const w = world();
  const [session] = w.sessions;
  const doc = t26.ulid();
  const image = imageOfOneMib(1);
  const recorded = async () => aboutDoc(await events(w.hub), doc).filter((e) => e.kind === 'doc.patched')
    .map((e) => ({ rev: e.data.rev, hash: e.data.hash, listing: (e as { evidence?: string[] }).evidence?.at(-1) }));

  const shown = await deepShow(session!.stand, { doc, document: boardWith(sha256Of(image)), include: ['issues'] });
  expect([shown.reply['outcome'], shown.reply['rev']], JSON.stringify(shown.reply).slice(0, 900)).toEqual(['presented', 1]);
  put(join(t26.rootOf(w.home), 'evidence'), image);
  const again = t26.valueOf(await t26.callTool(session!.stand, 'deep_show', { doc, mode: 'bounds' }), 'a diagnostic view');
  expect([again.outcome, again.rev], JSON.stringify(again).slice(0, 900)).toEqual(['presented', 1]);
  const [first, second, ...more] = await recorded();
  expect(more).toEqual([]);
  expect([second?.rev, second?.hash], 'one revision, recorded twice').toEqual([first?.rev, first?.hash]);
  expect(second?.listing, 'the asset has its bytes now').not.toBe(first?.listing);

  await restartHub(w);
  await session!.stand.hook(w.hub, 'PreToolUse');
  await patched(session!, doc, 1, [{ op: 'set', id: 'card', path: 'items/card/params/box', value: [0, 0, 50, 40] }], 2);
  expect((await recorded()).at(-1)?.listing, "the patched revision names the later event's listing").toBe(second?.listing);
}, TEST_MS);
