import { readFileSync } from 'node:fs';
import test from 'node:test';
import {
  DIMS, LOOKS, TEST_MS, blankUnderGuard, decodedPng, drawn, goldenProblems, gpuBinary, judgedByGolden, litShare, metalMac, missesGolden, named, noGolden, packCopy,
  printPack, referenceMac, sameDrawingProblems, settle, tag, tempDir, underLease,
} from './helpers.mjs';

const TAG = tag(1);
const BLACK = 'draws_black';
const NOT_DARK = 0.02;
const PLANTED = 'print.engraving';
const LENDER = 'print.relief_cut';
const KEPT_BY_THE_PLANTED_LOOK = ['id', 'description', 'cost', 'limits', 'preview'];

function plantedLookFailsProblems(verdicts, failures) {
  if (verdicts.some(noGolden)) return [`INCONCLUSIVE: the goldens of ${PLANTED} and ${LENDER} aren't all recorded, so nothing can miss them`];
  if (verdicts.some((v) => v.verdict === 'INCONCLUSIVE')) return [`INCONCLUSIVE: the goldens of ${PLANTED} and ${LENDER} were recorded under another fingerprint`];
  const problems = [];
  for (const dim of DIMS) {
    const own = verdicts.find((v) => v.look === PLANTED && v.dim === dim);
    if (!own || !missesGolden(own)) problems.push(`${named(PLANTED, dim)}, drawn with ${LENDER}'s passes, reads ${own?.verdict ?? 'nothing'} against its golden: the check doesn't fail a look drawn with another look's passes`);
    else if (!failures.some((f) => f.startsWith(`${named(PLANTED, dim)} misses its golden`))) problems.push(`${named(PLANTED, dim)} misses its golden, and no finding of the check names it: ${failures.join(' | ')}`);
    const lender = verdicts.find((v) => v.look === LENDER && v.dim === dim);
    if (lender?.verdict !== 'PASS') problems.push(`BLOCKED: ${named(LENDER, dim)} reads ${lender?.verdict ?? 'nothing'} against its own golden, so the goldens aren't the shipped looks'`);
  }
  const others = failures.filter((f) => !f.startsWith(`look ${PLANTED} `));
  if (others.length) problems.push(`the check on the planted look names more than ${PLANTED}: ${others.join(' | ')}`);
  return problems;
}

test(`${TAG} the shared test scene, its data unchanged, renders in each of the fourteen print@1 looks in 2D and 3D, each frame matching its golden pixel hash on the reference Mac with the blank guard before the comparison`, { timeout: TEST_MS }, async () => {
  settle(TAG, printPack().problems);
  await referenceMac('a pixel hash');
  const bin = gpuBinary();
  const dir = tempDir('goldens');
  try {
    const { frames, problems, verdicts } = await underLease('the scene in every print@1 look', async () => {
      const got = await drawn(bin, dir.dir, LOOKS, { what: 'the scene in every print@1 look' });
      return { ...got, verdicts: await judgedByGolden(bin, dir.dir, got.frames) };
    });
    settle(TAG, [...problems, ...sameDrawingProblems(frames, LOOKS), ...goldenProblems(verdicts)]);
  } finally { dir.remove(); }
});

test(`${TAG} a planted look that draws a black frame reads BLOCKED under the guard, never PASS: each print@1 look in 2D and 3D under --planted ${BLACK}`, { timeout: TEST_MS }, async () => {
  settle(TAG, printPack().problems);
  metalMac('the blank guard');
  const bin = gpuBinary();
  const dir = tempDir('black');
  try {
    const { frames, problems, verdicts } = await underLease('the scene drawn black', async () => {
      const got = await drawn(bin, dir.dir, LOOKS, { planted: BLACK, what: 'the scene in every print@1 look, drawn black' });
      return { ...got, verdicts: await judgedByGolden(bin, dir.dir, got.frames) };
    });
    settle(TAG, [...problems, ...verdicts.filter((v) => !blankUnderGuard(v)).map((v) => {
      const lit = litShare(decodedPng(readFileSync(frames.get(`${v.look} ${v.dim}`).png)));
      return lit > NOT_DARK
        ? `BLOCKED: ${named(v.look, v.dim)} under --planted ${BLACK} is no black frame, ${(lit * 100).toFixed(1)}% of its pixels are lit, so the planted look didn't draw black there and the guard wasn't read on one`
        : `${named(v.look, v.dim)}, drawn black, reads ${v.verdict} ${v.reason} under the guard, not BLOCKED as blank`;
    })]);
  } finally { dir.remove(); }
});

test(`${TAG} a planted look that draws the scene with another look's passes misses that look's golden and fails, naming the look: ${PLANTED} drawn with ${LENDER}'s passes misses its goldens in 2D and 3D, and ${LENDER} keeps its own`, { timeout: TEST_MS }, async (t) => {
  settle(TAG, printPack().problems);
  await referenceMac('a pixel hash');
  const bin = gpuBinary();
  const dir = tempDir('planted');
  const copy = packCopy((manifest) => {
    const own = manifest.looks[PLANTED];
    manifest.looks[PLANTED] = { ...structuredClone(manifest.looks[LENDER]), ...Object.fromEntries(KEPT_BY_THE_PLANTED_LOOK.filter((field) => field in own).map((field) => [field, own[field]])) };
  });
  try {
    const pair = [PLANTED, LENDER];
    const { shipped, planted, verdicts } = await underLease('the planted look', async () => {
      const shipped = await drawn(bin, dir.dir, pair, { what: `${PLANTED} and ${LENDER} as shipped` });
      const planted = await drawn(bin, dir.dir, pair, { dir: copy.dir, what: `${PLANTED} with ${LENDER}'s passes` });
      return { shipped, planted, verdicts: await judgedByGolden(bin, dir.dir, planted.frames) };
    });
    const problems = [...shipped.problems, ...planted.problems];
    for (const dim of DIMS) {
      if (planted.at(PLANTED, dim)?.hash === shipped.at(PLANTED, dim)?.hash) problems.push(`${named(PLANTED, dim)} draws the same pixels with ${LENDER}'s passes as with its own, so it has no passes of its own to miss`);
      if (planted.at(LENDER, dim)?.hash !== shipped.at(LENDER, dim)?.hash) problems.push(`BLOCKED: ${named(LENDER, dim)} draws other pixels from the planted pack, which leaves it as shipped`);
    }
    settle(TAG, problems);
    const failures = goldenProblems(verdicts);
    t.diagnostic(`the check on ${PLANTED} drawn with ${LENDER}'s passes: ${failures.join(' | ') || 'no finding'}`);
    settle(TAG, plantedLookFailsProblems(verdicts, failures));
  } finally { dir.remove(); copy.remove(); }
});
