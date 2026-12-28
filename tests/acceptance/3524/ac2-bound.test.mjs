import test from 'node:test';
import { fixtures484, gpuBinary, gpuRun, referenceMac, tempDir, underLease } from './drive.mjs';
import { LIST, LIST_SIZE, estimateCalls, listClicks, listDocument, listOperators, withEstimates, writeJson } from './fixtures.mjs';
import { AC, batchesOf, boundProblems, drawnOf, fullListProblems, plantFailsProblems, rowsDrewProblems, settle } from './judge.mjs';

const TAG = `AC2 ${AC[2]}`;
const PLUS_ONE = 'compact_rows_plus_one';
const UNBOUNDED = 'draw_count_unbounded';

async function listDocuments(bin, dir) {
  const operators = [...listOperators(false), ...listOperators(true)];
  const replies = await gpuRun(bin, dir, estimateCalls(operators), { what: 'deep-gpu run (the check of this suite\'s operators)' });
  const { operators: costed, problems } = withEstimates(operators, replies);
  settle(TAG, problems);
  return {
    full: writeJson(dir, 'list-full', listDocument('list-full-3524', costed.slice(0, 2))),
    oneShort: writeJson(dir, 'list-one-short', listDocument('list-one-short-3524', costed.slice(2))),
  };
}

async function framesDrawn(planted) {
  const bin = gpuBinary();
  const { view3dCall } = await fixtures484();
  const dir = tempDir('list');
  try {
    return await underLease('the list\'s frames', async () => {
      const docs = await listDocuments(bin, dir.dir);
      const frame = (doc, extra = {}) => view3dCall({ doc, size: LIST_SIZE, counts: true, clicks: listClicks(), ...extra });
      const calls = { full: frame(docs.full), unoccluded: frame(docs.full, { occlusion: 'off' }), ...(planted ? {} : { reported: frame(docs.full, { cull_report: true }), short: frame(docs.oneShort) }) };
      const what = planted ? `deep-gpu run --planted ${planted}` : 'deep-gpu run';
      const replies = await gpuRun(bin, dir.dir, Object.values(calls), { planted, what });
      const read = Object.keys(calls).map((name, i) => [name, drawnOf(replies[i], `${what}, the ${name} call`)]);
      settle(TAG, read.flatMap(([, r]) => r.problems));
      return Object.fromEntries(read.map(([name, r]) => [name, r.frames[0]]));
    });
  } finally { dir.remove(); }
}

let shipped;
const framesWithTheCountAtTheRows = () => (shipped ??= framesDrawn(null).then((frames) => {
  settle(TAG, fullListProblems(frames, LIST, 'the shipped program\'s frame of the full list'));
  return frames;
}));

test(`${TAG} a planted compact that writes its batch's rows plus one as the count (--planted ${PLUS_ONE}) draws no row past the batch's last: on Metal the frame's pixel hash equals the frame drawn with the count at the rows, with occlusion on and off, and a count one under the rows draws as the compact wrote it`, { timeout: 12 * 60_000 }, async () => {
  await referenceMac('a pixel hash');
  const reference = await framesWithTheCountAtTheRows();
  const planted = await framesDrawn(PLUS_ONE);
  const [occluded, unoccluded] = [`under --planted ${PLUS_ONE}`, `under --planted ${PLUS_ONE} with occlusion off`];
  settle(TAG, [
    ...boundProblems(reference.full, planted.full, LIST, occluded), ...rowsDrewProblems(planted.full, LIST, occluded),
    ...boundProblems(reference.unoccluded, planted.unoccluded, LIST, unoccluded), ...rowsDrewProblems(planted.unoccluded, LIST, unoccluded),
  ]);
});

test(`${TAG} a planted draw that takes the count unbounded (--planted ${UNBOUNDED}) fails the same check, naming the batch, while the batch's own rows still draw`, { timeout: 12 * 60_000 }, async (t) => {
  await referenceMac('a pixel hash');
  const reference = await framesWithTheCountAtTheRows();
  const planted = await framesDrawn(UNBOUNDED);
  const what = `under --planted ${UNBOUNDED}`;
  const failures = boundProblems(reference.full, planted.full, LIST, what);
  t.diagnostic(`the check on --planted ${UNBOUNDED}: ${failures.join(' | ') || 'no finding'}`);
  settle(TAG, [...plantFailsProblems(failures, batchesOf(reference.full, LIST.item, 'view')[0], UNBOUNDED), ...rowsDrewProblems(planted.full, LIST, what)]);
});
