import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { AC, requireCore } from './hub.mjs';
import { SEED, firstDifferingDocument, playScript } from './script.mjs';

let played;
before(async () => { requireCore(); played = await playScript(SEED); });
after(() => played?.hub.close());

test(`AC3 ${AC[3]} over a seeded script of shows, session ends, session starts and core restarts, a core that lived through it and a core started at its end give the same revisions, deep_query rows and snapshot hashes for every document`, async () => {
  const { hub, reader, steps, docs } = played;
  for (const kind of ['show', 'end', 'start', 'restart']) if (!steps.some((s) => s.startsWith(kind))) throw Error(`BLOCKED: seed ${SEED}'s script has no ${kind}: ${steps.join('; ')}`);
  if (!hub.record.length) throw Error(`BLOCKED: seed ${SEED}'s script presented no revision: ${steps.join('; ')}`);
  const differs = await firstDifferingDocument(hub, reader, docs);
  assert.equal(differs, null, `AC3 ${AC[3]}: seed ${SEED}, after ${steps.join('; ')}: ${differs}`);
});

test(`AC4 ${AC[4]} over that script no doc.patched of a document carries a revision number at or below an earlier one's`, () => {
  const { hub, steps, docs } = played;
  for (const doc of docs) {
    const revs = hub.patched(doc).map((e) => e.rev);
    const at = revs.findIndex((rev, i) => i > 0 && rev <= revs[i - 1]);
    assert.equal(at, -1, `AC4 ${AC[4]}: seed ${SEED}, document ${doc}'s doc.patched revisions in record order are ${JSON.stringify(revs)}; after ${steps.join('; ')}`);
  }
});
