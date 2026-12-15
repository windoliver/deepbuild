import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { AC, SESSION, docId, openSide, panelOf, pictures, query, rasterized, removePictures, renderBack, scratch, showBinary } from './core.mjs';

const DOCUMENTS = 4;
let open: { side: { close(): Promise<void> }; space: { remove(): void } }[] = [];
afterEach(async () => { for (const o of open.splice(0)) { await o.side.close(); o.space.remove(); } });
beforeAll(() => { showBinary(); }, 900_000);

async function panel() {
  const space = scratch();
  const side = openSide();
  open.push({ side, space });
  const last = await panelOf(side, space.evidence, DOCUMENTS);
  const shas = pictures(last.presented);
  if (shas.length !== DOCUMENTS) throw Error(`BLOCKED: the last whole revision presented ${shas.length} writer-layer pictures, not one for each of the ${DOCUMENTS} documents on the panel: ${JSON.stringify(last.presented).slice(0, 600)}`);
  return { side, evidence: space.evidence, shas, rev: last.reply.rev };
}

describe(`${AC[1]} a render-back and a deep_query build no presentation`, () => {
  it(`${AC[1]} the core's answer to a render-back carries no presented and rasterizes no writer layer's picture, with ${DOCUMENTS} documents on the panel`, async () => {
    const { side, evidence, shas } = await panel();
    removePictures(evidence, shas);
    const answer = await side.send({ call: renderBack(docId(1), 1) });
    expect(answer.ok, `the render-back is answered: ${JSON.stringify(answer).slice(0, 400)}`).toBe(true);
    expect(answer.reply?.rev, 'the render-back is of revision 1').toBe(1);
    const own = new Set((answer.reply?.snapshots ?? []).map((s) => s?.sha256));
    const counted = rasterized(evidence, shas.filter((sha) => !own.has(sha)));
    expect({ presented: answer.presented != null, rasterized: counted }, `the render-back's answer, and the writer-layer pictures it rasterized again into the evidence store (session ${SESSION})`).toEqual({ presented: false, rasterized: 0 });
  }, 600_000);

  it(`${AC[1]} the core's answer to a deep_query carries no presented and rasterizes no writer layer's picture, with ${DOCUMENTS} documents on the panel`, async () => {
    const { side, evidence, shas } = await panel();
    removePictures(evidence, shas);
    const answer = await side.send({ call: query(docId(1)) });
    expect(answer.ok, `the deep_query is answered: ${JSON.stringify(answer).slice(0, 400)}`).toBe(true);
    expect(Array.isArray(answer.reply?.rows), `the deep_query answers rows: ${JSON.stringify(answer.reply).slice(0, 400)}`).toBe(true);
    expect({ presented: answer.presented != null, rasterized: rasterized(evidence, shas) }, 'the deep_query\'s answer, and the writer-layer pictures it rasterized again into the evidence store').toEqual({ presented: false, rasterized: 0 });
  }, 600_000);
});
