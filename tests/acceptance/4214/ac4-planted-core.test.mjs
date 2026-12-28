import assert from 'node:assert/strict';
import test from 'node:test';
import { compareWithRecord } from '../3262-redraft-4212/side.mjs';
import { BOUND_DOC, DOCS, docId, READING, readingAt, revisionsRead, sessionId, sessionOf, showBinary, showCall, SIZE_2D, startingRecord, worldOf } from './core.mjs';
import { AC } from './judge.mjs';

const ROUNDS = 2;
const VALUES = [[13, 2000], [14, 3000]];

async function readsOfTheBoundDocument(send, rev, width) {
  const n = BOUND_DOC;
  await send(revisionsRead(n));
  await send({ call: { call: 'deep_query', session: sessionId(sessionOf(n)), doc: docId(n), rev, select: 'summary' } });
  await send({ call: { call: 'render_back', doc: docId(n), t: 0, rev, size: SIZE_2D, session: sessionId(sessionOf(n)) } });
  return send(showCall(n, width));
}

test(`AC4 ${AC[4]} every reply of the canvas core after a new value of a reading a kept call binds equals that of #3262's reference as redrafted for #4212, so a core that keeps its hub across it fails naming the first reply that differs`, { timeout: 30 * 60_000 }, async (t) => {
  showBinary();
  let rev = null, width = 100, sentShows = 0, changes = 0;
  const run = await compareWithRecord('four documents, one binding a reading that takes new values', async ({ send }) => {
    let record = startingRecord();
    await send({ world: worldOf({ record }) });
    for (let round = 0; round < ROUNDS; round += 1) {
      for (const n of DOCS) {
        width += 7;
        const answer = await send(showCall(n, width));
        if (answer?.reply?.outcome !== 'presented') throw Error(`BLOCKED: the show of ${docId(n)} was not presented: ${JSON.stringify(answer).slice(0, 600)}`);
        sentShows += 1;
        if (n === BOUND_DOC) rev = answer.reply.rev;
      }
    }
    await send(revisionsRead(BOUND_DOC));
    for (const [value, asOf] of VALUES) {
      record = { ...record, [READING]: readingAt(value, asOf) };
      await send({ world: worldOf({ record }) });
      changes += 1;
      const shown = await readsOfTheBoundDocument(send, rev, width);
      if (typeof shown?.reply?.rev === 'number') rev = shown.reply.rev;
    }
  });
  t.diagnostic(`${sentShows} shows, ${changes} new values of ${READING}; ${run.calls} calls compared, ${run.kept} kept, ${run.scenarios} fresh hubs; outcomes ${JSON.stringify(run.outcomes)}`);
  if (!run.outcomes.presented) throw Error(`BLOCKED: no revision was presented (outcomes ${JSON.stringify(run.outcomes)})`);
  assert.ok(run.difference === null, `AC4 ${AC[4]}: after a new value of ${READING}, which ${docId(BOUND_DOC)} binds, ${run.difference?.text}`);
});
