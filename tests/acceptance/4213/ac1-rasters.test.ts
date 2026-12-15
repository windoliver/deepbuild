import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { openSide, panelOfMany, scratch, showBinary } from '../4215/core.mjs';
import { AC, load, picturesIn, removePicturesIn, wholeRevision } from './panel.mjs';

const DOCUMENTS = 64;
let open: { side: { close(): Promise<void> }; space: { remove(): void } }[] = [];
afterEach(async () => { for (const o of open.splice(0)) { await o.side.close(); o.space.remove(); } });
beforeAll(() => { showBinary(); }, 900_000);

describe(`${AC[1]} a whole revision rasterizes only the writer layer whose picture changed`, () => {
  it(`${AC[1]} with ${DOCUMENTS} documents on the panel, a whole revision of one of them rasterizes one picture, counted as the pictures it writes into an evidence store emptied of pictures`, async () => {
    const space = scratch();
    const side = openSide();
    open.push({ side, space });
    await panelOfMany(side, space.evidence, DOCUMENTS);
    await wholeRevision(side, 2, 1);
    removePicturesIn(space.evidence);
    const answer = await wholeRevision(side, 1, 1);
    const rasterized = picturesIn(space.evidence);
    console.log(`${AC[1]} reading: ${rasterized.length} pictures rasterized by a whole revision of document 1 at revision ${answer.reply.rev}, with ${DOCUMENTS} documents on the panel (load ${load().join(' ')})`);
    expect(rasterized.length, `the pictures a whole revision of one document rasterized into the evidence store, with ${DOCUMENTS} documents on the panel`).toBe(1);
  }, 900_000);
});
