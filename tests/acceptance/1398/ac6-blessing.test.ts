import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  FEATURE_ABSENT, ID, PANCAKED, TIMEOUT, WITHHELD_FEATURE, absentFailures, arr, blessCall, brief, goldenCall, gpuScene, inconclusive, isObject, listOf, namesRow, none,
  proof, requireGpu, rowsOf, runGpu, str, useBins, useFolders, view3dOf, writeJson, type JsonObject,
} from './helpers.ts';

const bin = useBins(['deep-gpu']);
const folder = useFolders();

const TODAY = '2031-03-10';
const ENDS = '2031-06-30';
const DAY_AFTER = '2031-07-01';
const ENDED = '2031-01-31';
const REASON = 'An acceptance fixture: the frame is blessed on a device created without depth-clip control.';
const ADAPTER: JsonObject = { call: 'adapter' };

const golden = (store: string, fixture: string): boolean => existsSync(join(store, `${fixture}.golden.json`));
function features(reply: JsonObject, field: 'granted' | 'withheld'): string[] {
  return arr(reply[field], `the adapter call: ${field}`).map((f, i) => str(f, `the adapter call: ${field}[${i}]`));
}

function refusalFailures(reply: JsonObject, store: string, fixture: string, what: string): string[] {
  const failures: string[] = [];
  if (reply['outcome'] !== 'refused') failures.push(`${what} isn't refused: ${brief(reply, 500)}`);
  if (golden(store, fixture)) failures.push(`${what} recorded a golden for ${fixture}`);
  const list = listOf(reply, `${what}: the refusal`);
  failures.push(...absentFailures(list, `${what}: the refusal`));
  const row = rowsOf(list.rows, FEATURE_ABSENT, PANCAKED)[0];
  if (row && !namesRow(reply, row)) failures.push(`${what}: the refusal doesn't name the row: ${brief(reply, 500)}`);
  return failures;
}

describe(`${ID[6]} a baseline is blessed only from a render with an empty fallback list, or under a waiver with an end date`, () => {
  it(`${ID[6]} blessing a frame drawn without depth-clip control is refused, naming the row, with no waiver, with a waiver that has no end date and with one that has ended; a live waiver passes, the golden check passes up to its end date and fails the day after`, () => {
    requireGpu('a 3D frame');
    const out = folder();
    const store = join(out, 'goldens');
    const view = view3dOf(writeJson(out, 'baseline.json', gpuScene()));
    const [seam, unwaived, endless, ended, waived, live, last, after] = runGpu(bin('deep-gpu'), out, [
      ADAPTER,
      blessCall(store, 'unwaived', view, TODAY),
      blessCall(store, 'endless', view, TODAY, { reason: REASON }),
      blessCall(store, 'ended', view, TODAY, { reason: REASON, ends: ENDED }),
      blessCall(store, 'waived', view, TODAY, { reason: REASON, ends: ENDS }),
      goldenCall(store, 'waived', view, TODAY),
      goldenCall(store, 'waived', view, ENDS),
      goldenCall(store, 'waived', view, DAY_AFTER),
    ], { withhold: [WITHHELD_FEATURE] });
    expect(features(seam!, 'withheld'), `the device was created without ${WITHHELD_FEATURE}`).toContain(WITHHELD_FEATURE);
    expect(features(seam!, 'granted'), `the device was created without ${WITHHELD_FEATURE}`).not.toContain(WITHHELD_FEATURE);
    proof('blessing under a withheld feature', {
      unwaived: unwaived!, endless: endless!, ended: ended!, waived: waived!,
      checks: [live!, last!, after!].map((g) => ({ verdict: g['verdict'] ?? null, reason: g['reason'] ?? null })),
    });
    const failures = [
      ...refusalFailures(unwaived!, store, 'unwaived', 'blessing with no waiver'),
      ...refusalFailures(endless!, store, 'endless', 'blessing under a waiver with no end date'),
      ...refusalFailures(ended!, store, 'ended', `blessing on ${TODAY} under a waiver that ended ${ENDED}`),
    ];
    if (waived!['outcome'] !== 'decided') failures.push(`blessing on ${TODAY} under a waiver that ends ${ENDS} isn't decided: ${brief(waived, 500)}`);
    else {
      failures.push(...absentFailures(listOf(waived!, 'the waived blessing'), 'the waived blessing'));
      if (!golden(store, 'waived')) failures.push('the waived blessing recorded no golden');
    }
    if (live!['verdict'] !== 'PASS') failures.push(`the golden check on ${TODAY}, while the waiver lasts, reads ${brief(live!['verdict'])} (${brief(live!['reason'])}), not PASS`);
    if (last!['verdict'] !== 'PASS') failures.push(`the golden check on ${ENDS}, the waiver's end date, reads ${brief(last!['verdict'])} (${brief(last!['reason'])}), not PASS`);
    if (after!['verdict'] !== 'FAIL') failures.push(`the golden check on ${DAY_AFTER}, the day after the waiver's end date, reads ${brief(after!['verdict'])} (${brief(after!['reason'])}), not FAIL`);
    none(failures, ID[6]);
  }, TIMEOUT);

  it(`${ID[6]} with depth-clip control granted the same frame's list is empty, its blessing needs no waiver, and its golden check passes on any date`, () => {
    requireGpu('a 3D frame');
    const out = folder();
    const store = join(out, 'goldens');
    const view = view3dOf(writeJson(out, 'baseline.json', gpuScene()));
    const [seam, blessed, later] = runGpu(bin('deep-gpu'), out, [ADAPTER, blessCall(store, 'clean', view, TODAY), goldenCall(store, 'clean', view, DAY_AFTER)]);
    const gated = arr(seam!['table'], 'the adapter call: table').filter(isObject).filter((r) => r['required'] === false).map((r) => str(r['feature'], 'the table\'s feature'));
    const missing = gated.filter((f) => !features(seam!, 'granted').includes(f));
    if (missing.length) inconclusive(`this machine's device was created without ${missing.join(', ')}, so no frame it draws has an empty list`);
    proof('blessing with every gated feature granted', { blessed: blessed!, check: { verdict: later!['verdict'] ?? null, reason: later!['reason'] ?? null } });
    const list = listOf(blessed!, 'the blessing');
    const failures = [...list.failures];
    if (list.rows.length) failures.push(`the blessing's render lists ${brief(blessed!['degradations'], 400)} with every gated feature granted`);
    if (blessed!['outcome'] !== 'decided') failures.push(`blessing a frame with an empty list isn't decided: ${brief(blessed, 500)}`);
    else if (!golden(store, 'clean')) failures.push('the blessing recorded no golden');
    if (later!['verdict'] !== 'PASS') failures.push(`the golden check reads ${brief(later!['verdict'])} (${brief(later!['reason'])}), not PASS`);
    none(failures, ID[6]);
  }, TIMEOUT);
});
