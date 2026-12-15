import { describe, expect, it } from 'vitest';
import {
  CHURN, FOOTPRINT, ID, drawCall, freshDraw, holderProblems, none, opensCall, opensOf, payload, pixelHash, runGpu, scratch, short, stored, useDeepGpu, writeJson,
  type JsonObject, type Open,
} from './helpers.ts';

const bin = useDeepGpu();
const LAST = CHURN - 1;
const READ_AFTER = new Set([0, 499, 999, 1_499, LAST]);

interface LongRun { hashes: (string | null)[]; readings: { drawn: number; reply: JsonObject }[]; redrawn: JsonObject; after: JsonObject; opens: JsonObject; opensLast: JsonObject }

let longRun: { run: LongRun } | { error: unknown } | null = null;
function drawAllInOneProcess(): LongRun {
  if (longRun === null) {
    try { longRun = { run: drawAll() }; } catch (error) { longRun = { error }; }
  }
  if ('error' in longRun) throw longRun.error;
  return longRun.run;
}

function drawAll(): LongRun {
  const out = scratch();
  const calls: JsonObject[] = [];
  const at: { draw: number[]; read: { drawn: number; index: number }[] } = { draw: [], read: [] };
  for (let k = 0; k < CHURN; k++) {
    at.draw.push(calls.length);
    calls.push(drawCall(writeJson(out, `doc-${k}`, stored(k))));
    if (READ_AFTER.has(k)) {
      at.read.push({ drawn: k + 1, index: calls.length });
      calls.push(FOOTPRINT);
    }
  }
  const redrawAt = calls.length;
  calls.push(drawCall(writeJson(out, 'doc-0-again', stored(0))), FOOTPRINT, opensCall(writeJson(out, 'payload-0', payload(0))), opensCall(writeJson(out, `payload-${LAST}`, payload(LAST))));
  const replies = runGpu(bin(), out, calls, `${CHURN} documents, each with its own operator program, in one deep-gpu process`);
  const run: LongRun = {
    hashes: at.draw.map((i) => pixelHash(replies[i])),
    readings: at.read.map(({ drawn, index }) => ({ drawn, reply: replies[index]! })),
    redrawn: replies[redrawAt]!,
    after: replies[redrawAt + 1]!,
    opens: replies[redrawAt + 2]!,
    opensLast: replies[redrawAt + 3]!,
  };
  const undrawn = run.hashes.flatMap((h, k) => (h === null ? [`document ${k} isn't drawn: ${short(replies[at.draw[k]!])}`] : []));
  none(undrawn.slice(0, 10), `each of the ${CHURN} documents is drawn with a pixel hash in the one process`);
  return run;
}

function opensInFreshProcess(k: number): { fresh: Open; same: Open } {
  const out = scratch();
  const [reply] = runGpu(bin(), out, [opensCall(writeJson(out, `payload-${k}`, payload(k)))], `the first frame wait of document ${k} in a fresh deep-gpu process`);
  return opensOf(reply, `the first frame wait of document ${k} in a fresh process`);
}

describe(`${CHURN} documents with different operator programs through one deep-gpu process`, () => {
  it(`${ID.bound} after 1, 500, 1,000, 1,500 and 2,000 documents with different operator programs, and after the first drawn again, the device's kept holder holds entries and bytes within its declared bounds`, () => {
    const run = drawAllInOneProcess();
    const problems = [...run.readings, { drawn: CHURN + 1, reply: run.after }].flatMap(({ drawn, reply }) => holderProblems(reply, drawn));
    console.log(`PROOF ${ID.bound} holder gauges after ${CHURN + 1} documents: ${short((run.after['reading'] as JsonObject | undefined)?.['gauges'], 3000)}`);
    none(problems.slice(0, 12), `the device's kept modules, layouts and pipelines within their declared bounds through ${CHURN} different programs`);
  }, 3_600_000);

  it(`${ID.pixels} after the 2,000 documents, the first document drawn again gives the same pixels as in a fresh process and, opened once more, makes the pipelines a fresh process makes on its second open, as does the newest document opened twice after it`, () => {
    const run = drawAllInOneProcess();
    const again = pixelHash(run.redrawn);
    expect(again, `document 0 drawn again after ${CHURN} documents is drawn with a pixel hash: ${short(run.redrawn)}`).not.toBeNull();
    const fresh0 = freshDraw(bin(), 0);
    const freshLast = freshDraw(bin(), LAST);
    expect(fresh0, `the operator's program reaches the pixels: documents 0 and ${LAST} draw different frames in fresh processes`).not.toBe(freshLast);
    const long = opensOf(run.opens, `the first frame wait of document 0 after ${CHURN} documents`);
    const fresh = opensInFreshProcess(0);
    const longOpensLast = opensOf(run.opensLast, `the first frame wait of document ${LAST} after ${CHURN} documents`);
    const freshOpensLast = opensInFreshProcess(LAST);
    console.log(`PROOF ${ID.pixels} document 0: first ${run.hashes[0]}, again ${again}, fresh ${fresh0}; document ${LAST}: in the run ${run.hashes[LAST]}, fresh ${freshLast}; document 0's second open makes ${long.same.pipelines} pipelines after the run, ${fresh.same.pipelines} in a fresh process; document ${LAST}'s second open makes ${longOpensLast.same.pipelines} after the run, ${freshOpensLast.same.pipelines} in a fresh process`);
    expect(again, `document 0 drawn again after ${CHURN} documents in one process hashes ${again}, in a fresh process ${fresh0}`).toBe(fresh0);
    expect(run.hashes[LAST], `document ${LAST}, the newest entry when it was drawn, hashes ${run.hashes[LAST]} in the long process, ${freshLast} in a fresh one`).toBe(freshLast);
    expect(long.same.pipelines, `document 0 drawn again after ${CHURN} documents: its second open makes ${long.same.pipelines} pipelines, a fresh process's second open ${fresh.same.pipelines}; the holder didn't keep what it just made`).toBe(fresh.same.pipelines);
    expect(longOpensLast.same.pipelines, `document ${LAST}, the newest, opened after ${CHURN} documents: its second open makes ${longOpensLast.same.pipelines} pipelines, a fresh process's second open ${freshOpensLast.same.pipelines}; the full holder didn't keep what its first open just made`).toBe(freshOpensLast.same.pipelines);
  }, 3_600_000);
});
