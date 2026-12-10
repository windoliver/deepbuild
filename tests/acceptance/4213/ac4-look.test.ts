import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { naming, ownLook, seed } from '../1719/helpers.ts';
import { docId, figure, openSide, scratch, show, showBinary, world } from '../4215/core.mjs';
import { AC, picturesIn, revision, wholeRevision, writerLayer, writerLayers } from './panel.mjs';

const DOCUMENTS = 4;
const LOOK = 'look-4213-brick';
let open: { side: { close(): Promise<void> }; space: { remove(): void } }[] = [];
afterEach(async () => { for (const o of open.splice(0)) { await o.side.close(); o.space.remove(); } });
beforeAll(() => { showBinary(); }, 900_000);

describe(`${AC[4]} a revision that names a look rasterizes every picture again`, () => {
  it(`${AC[4]} with ${DOCUMENTS} documents on the panel, a whole revision of one of them that names a look gives each of their writer layers a new picture, each rasterized into the evidence store`, async () => {
    const space = scratch();
    const side = openSide();
    open.push({ side, space });
    const set = await side.send({ world: world(space.evidence, DOCUMENTS) });
    if (set.ok !== true) throw Error(`BLOCKED: the canvas core refused the world: ${JSON.stringify(set).slice(0, 600)}`);
    const had = new Map<string, string | null>();
    for (let n = 1; n <= DOCUMENTS; n++) {
      const shown = await wholeRevision(side, n, 0, figure(n));
      for (const l of writerLayers(shown.presented)) had.set(writerLayer(l), l.picture ?? null);
    }
    if (had.size !== DOCUMENTS) throw Error(`BLOCKED: the shows presented ${had.size} writer layers, not one for each of the ${DOCUMENTS} documents`);
    const sha = seed(space.evidence, Buffer.from(JSON.stringify(ownLook(LOOK, { palette: { paper: '#f2f0ea', ink: '#7a1f1f', slate: '#8a9099', coal: '#14161a', brick: '#22252b', sand: '#e0c060' } }))));
    const before = new Set(picturesIn(space.evidence));
    const answer = await side.send({ call: show(docId(1), { ...revision(1, 1), ...naming(LOOK, { [LOOK]: sha }) }) });
    expect(answer?.reply?.outcome, `the whole revision that names the look is presented: ${JSON.stringify(answer?.reply).slice(0, 600)}`).toBe('presented');
    const layers = writerLayers(answer.presented);
    const rasterized = picturesIn(space.evidence).filter((p) => !before.has(p));
    expect(layers.map(writerLayer).sort(), 'the writer layers the revision that names the look presents').toEqual([...had.keys()].sort());
    expect(layers.filter((l) => l.picture === had.get(writerLayer(l))).map((l) => `${writerLayer(l)} (${l.name})`), 'the writer layers that kept the picture they had before the look').toEqual([]);
    expect(layers.filter((l) => !rasterized.includes(l.picture)).map((l) => `${writerLayer(l)} (${l.name}): ${l.picture}`), 'the writer layers whose picture the revision didn\'t rasterize').toEqual([]);
    expect(rasterized.length, 'the pictures the revision that names the look rasterized into the evidence store').toBe(DOCUMENTS);
  }, 600_000);
});
