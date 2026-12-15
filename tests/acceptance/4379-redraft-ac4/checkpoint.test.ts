import { beforeAll, describe, expect, it } from 'vitest';
import {
  AC4, RATIO, ROUNDTRIP_TIMES, TIMEOUT, bench, builtTree, changedSuiteFiles, checkpointFailures, inconclusive, judgedRoundtrip,
  lastCommitTouching, measuredRoundtrips, median, mergeBase, probe, show, tilde, type Obj, type Tree
} from './helpers.ts';

const trees: { base?: Tree; head?: Tree } = {};
beforeAll(() => {
  trees.base = builtTree('base');
  trees.head = builtTree('head');
}, TIMEOUT);
const built = (): { base: Tree; head: Tree } => {
  expect(trees.base && trees.head, 'the merge base and the change each build the probe').toBeTruthy();
  return { base: trees.base!, head: trees.head! };
};

describe(`${AC4} a moving 200-box pile's rigid-body checkpoint against the merge base's bincode@1 world in base64 JSON`, () => {
  it(`${AC4} the checkpoint of the moving pile at step 120 is at least ${RATIO}x smaller than the merge base's base64 JSON and restores bit for bit into a fresh and a rolled-back backend over 120 steps`, () => {
    const { base, head } = built();
    const baseFacts = probe(base, ['facts']);
    const headFacts = probe(head, ['facts']);
    console.log(`${AC4}: base ${base.rev} ${show(baseFacts)}; head ${head.rev} ${show(headFacts)}`);
    const failures = checkpointFailures(baseFacts, headFacts).map((f) => f.what);
    expect(failures, `${AC4}:\n  ${failures.join('\n  ')}`).toEqual([]);
  }, TIMEOUT);

  it(`${AC4} the same judge fails a checkpoint that is the merge base's bincode bytes and one that restores the step before`, () => {
    const { base, head } = built();
    const baseFacts = probe(base, ['facts']);
    const stale: Obj = probe(head, ['facts', '--plant', 'stale']);
    const asBase = checkpointFailures(baseFacts, baseFacts);
    const asStale = checkpointFailures(baseFacts, stale);
    expect(asBase.filter((f) => f.kind === 'size').length, `the base's own bytes fail on size: ${show(asBase)}`).toBeGreaterThan(0);
    expect(asStale.filter((f) => f.kind === 'restore').length, `a checkpoint restoring the step before fails bit for bit: ${show(asStale)}`).toBeGreaterThan(0);
  }, TIMEOUT);

  it(`${AC4} the #2009, #1918, #1919, #1921 and #4039 suites are unchanged from the merge base, by a judge that sees an earlier #2009 edit`, () => {
    const mb = mergeBase();
    const changed = changedSuiteFiles(mb, null);
    expect(changed, `files of those suites changed since the merge base ${mb}`).toEqual([]);
    const touched = lastCommitTouching('tests/acceptance/2009', mb);
    expect(changedSuiteFiles(`${touched}^`, mb).length, `the judge sees ${touched}'s edit of tests/acceptance/2009`).toBeGreaterThan(0);
  }, TIMEOUT);

  it(`${AC4} on a reference Mac at rest the pile's checkpoint + restore roundtrip takes at most ${ROUNDTRIP_TIMES}x the merge base's, and the same judge fails a roundtrip done six times`, async () => {
    const { base, head } = built();
    const b = await bench();
    const r = measuredRoundtrips(base, head);
    const limit = ROUNDTRIP_TIMES * median(r.base.runs);
    const verdict = judgedRoundtrip(b, limit, r.head, r.fingerprint);
    const twin = judgedRoundtrip(b, limit, r.twin, r.fingerprint);
    const baseLoaded = r.base.idle.some((cores) => cores === null || cores < 1000);
    const reading = `median roundtrip ms per run: base ${r.base.runs.map((v) => v.toFixed(4)).join(', ')}; head ${r.head.runs.map((v) => v.toFixed(4)).join(', ')}; sixfold twin ${r.twin.runs.map((v) => v.toFixed(4)).join(', ')}; limit ${limit.toFixed(4)} ms (${ROUNDTRIP_TIMES}x the base's median); idle cores base ${JSON.stringify(r.base.idle)} head ${JSON.stringify(r.head.idle)}; head ${verdict.status}${verdict.reason ? `: ${verdict.reason}` : ''}; twin ${twin.status}${twin.reason ? `: ${twin.reason}` : ''}; machine ${show(r.fingerprint)}`;
    console.log(`${AC4}: ${tilde(reading)}`);
    if (verdict.status === 'FAIL') expect.fail(`FAIL: ${tilde(reading)}`);
    if (verdict.status !== 'PASS' || baseLoaded) inconclusive(reading);
    if (twin.status !== 'FAIL') inconclusive(`the sixfold twin isn't failed by the same judge, so this run decides nothing: ${reading}`);
  }, TIMEOUT);
});
