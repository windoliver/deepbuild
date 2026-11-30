import test from 'node:test';
import { LOOKS, PACK_DIR, PACK_REL, SHOWPIECE, TEST_MS, admittedProblems, brief, installed, packCopy, printPack, refusedProblems, settle, showBinary, tag, text } from './helpers.mjs';

const TAG = tag(4);
const WITHOUT = [
  { look: 'print.litho', field: 'cost', what: 'print.litho without its cost' },
  { look: 'print.albumen', field: 'limits', what: 'print.albumen without its limits' },
];
const isMs = (v) => typeof v === 'number' && Number.isFinite(v) && v > 0 && v <= SHOWPIECE.gpu_ms;

test(`${TAG} every print@1 look carries its cost, its GPU ms at 1080p in 2D and in 3D within the showpiece class, and its known limits, and the pack's check admits the pack`, { timeout: TEST_MS }, async () => {
  const pack = printPack();
  settle(TAG, pack.problems);
  const problems = [];
  for (const id of LOOKS) {
    const { cost, limits } = pack.looks[id];
    if (!isMs(cost?.['2d']) || !isMs(cost?.['3d'])) problems.push(`${id} doesn't state its cost as GPU ms at 1080p in 2d and 3d, each above 0 and within the showpiece class's ${SHOWPIECE.gpu_ms} ms: ${brief(cost, 120)}`);
    if (!Array.isArray(limits) || limits.length === 0 || !limits.every(text)) problems.push(`${id} doesn't state its known limits as a list of sentences: ${brief(limits, 200)}`);
  }
  settle(TAG, problems);
  settle(TAG, admittedProblems(await installed(showBinary(), PACK_DIR, PACK_REL)));
});

test(`${TAG} the pack's check refuses a look without its cost and a look without its limits, each at the look's missing field, naming the look`, { timeout: TEST_MS }, async () => {
  const pack = printPack();
  settle(TAG, pack.problems);
  settle(TAG, WITHOUT.filter(({ look, field }) => pack.looks[look][field] === undefined).map(({ look, field }) => `${look} carries no ${field} for a copy to lose`));
  const bin = showBinary();
  const problems = [];
  for (const { look, field, what } of WITHOUT) {
    const copy = packCopy((manifest) => { delete manifest.looks[look][field]; });
    try {
      problems.push(...refusedProblems(await installed(bin, copy.dir, what), `looks/${look}/${field}`, look));
    } finally { copy.remove(); }
  }
  settle(TAG, problems);
});
