import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { AC, docId, openSide, patch, scratch, showBinary } from '../4215/core.mjs';
import { everyDocument, panelHeld } from './held.mjs';

const DOCUMENTS = 3;
let open: { side: { close(): Promise<void> }; space: { remove(): void } }[] = [];
afterEach(async () => { for (const o of open.splice(0)) { await o.side.close(); o.space.remove(); } });
beforeAll(() => { showBinary(); }, 900_000);

describe(`${AC[4]} a whole revision and a patch still answer with presented, and the hub records each`, () => {
  it(`${AC[4]} the core's answers to a whole revision and to a patch carry presented, and the layer list held from them has a writer-layer picture for each of the ${DOCUMENTS} documents on the panel`, async () => {
    const space = scratch();
    const side = openSide();
    open.push({ side, space });
    const { last: whole, held } = await panelHeld(side, space.evidence, DOCUMENTS);
    expect(whole.presented?.doc, `the whole revision's answer presents its document: ${JSON.stringify(whole).slice(0, 400)}`).toBe(docId(DOCUMENTS));
    expect(whole.presented?.rev, 'at its revision').toBe(whole.reply.rev);
    expect({ pictures: held.pictures().length, documents: held.documentsPictured() }, 'with a picture of each writer layer on the panel').toEqual({ pictures: DOCUMENTS, documents: everyDocument(DOCUMENTS) });
    const patched = held.hold(await side.send({ call: patch(docId(1), 1, 1) }));
    expect(patched.reply?.outcome, `the patch is applied: ${JSON.stringify(patched.reply).slice(0, 400)}`).toBe('applied');
    expect(patched.presented?.doc, `the patch's answer presents its document: ${JSON.stringify(patched).slice(0, 400)}`).toBe(docId(1));
    expect(patched.presented?.rev, 'at the revision the patch made').toBe(patched.reply.rev);
    expect(patched.presented?.patch, 'naming the patch').toBe(patch(docId(1), 1, 1).patch.patch);
    expect({ pictures: held.pictures().length, documents: held.documentsPictured() }, 'with a picture of each writer layer on the panel').toEqual({ pictures: DOCUMENTS, documents: everyDocument(DOCUMENTS) });
  }, 600_000);
});
