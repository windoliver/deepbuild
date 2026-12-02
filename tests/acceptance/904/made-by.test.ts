import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  AC, PLANTED, SHARE, TIMEOUT, exportShare, failsNaming, indexOf, madeByFailures, madeByOf, none, receiptOf, shareReceiptOf, shopDoc, useRun,
} from './helpers.ts';

const run = useRun();

function listed(evidence: string, ai: boolean, what: string, planted?: string): { failures: string[]; entries: number; texts: string[] } {
  const shop = shopDoc(evidence, { ai });
  const { reply, out } = exportShare(run.bin(), evidence, shop.doc, 'web', SHARE, join(run.dir(), 'web'), what, planted);
  const share = shareReceiptOf(receiptOf('web', reply, what), what);
  const html = indexOf(out, what).toString('utf8');
  const list = madeByOf(html);
  console.log(`${what}: the model-made list ${JSON.stringify(list.entries)}; receipt.share.model_made ${JSON.stringify(share.model_made)}`);
  return { failures: madeByFailures(html, share, shop, what), entries: list.entries.length, texts: list.entries.map((e) => `${e.sha256} ${e.text}`) };
}

describe(`${AC[10]} the card lists the model-made texture from its made_by, nothing for the hand-imported mesh, and never reads an author's field`, () => {
  it(`${AC[10]} the shop lists the texture with its tool, version and model and not the mesh, the receipt names the texture's hash, and data.ai none changes nothing`, () => {
    const evidence = run.dir();
    const plain = listed(evidence, false, 'the shop');
    none(plain.failures, 'the shop\'s model-made list');
    const ai = listed(evidence, true, 'the shop with data.ai none');
    none(ai.failures, 'the shop with data.ai none');
    expect(ai.texts, 'data.ai none changes nothing in the list').toEqual(plain.texts);
  }, TIMEOUT);

  it(`${AC[10]} a planted card that reads data.ai instead lists 0 model-made assets and fails, naming the texture`, () => {
    const evidence = run.dir();
    const twin = listed(evidence, true, `the shop with data.ai none (planted ${PLANTED.readsAiField})`, PLANTED.readsAiField);
    expect(twin.entries, `planted ${PLANTED.readsAiField} lists 0 model-made assets`).toBe(0);
    failsNaming(twin.failures, shopDoc(evidence).texture, `planted ${PLANTED.readsAiField}`);
  }, TIMEOUT);
});
