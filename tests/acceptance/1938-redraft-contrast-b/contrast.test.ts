// #1938.f19b61dd, its text-under-4.5:1 check, held against the WCAG 2 contrast ratio. A 3D scene of one screen-size
// label is stored twice: in the session look's `muted` role (the planted fault) and in its `ink` role (the clean twin).
// For each, render-back's snapshot is read by the WCAG 2 ratio of the label's most common ink color against the
// frame's most common color, and that reading decides what render.contrast's verdict must be: under 4.5:1 a FAIL with
// an error that has a code, names the label and carries a fix as patch ops; at 4.5:1 or more a PASS raising nothing.
// The fault's fix is sent as alpha's patch and the revision it makes must read 4.5:1 or more on its render-back.
// Wrong programs it fails: a check that passes the muted label, one that fails the ink label, one that names no code,
// no item or no patch ops, one whose fix leaves the text under 4.5:1, and the base's planted contrast_min_3, which
// holds text to 3:1 and so passes the muted label the WCAG 2 ratio reads between 3:1 and 4.5:1.
import { describe, expect, it } from 'vitest';
import {
  CRITERION, PLANTED_MIN_3, TIMEOUT, WCAG_MIN, brief, claimId, cleanFailures, contrastRowOf, describeReading, docId, faultFix, gateRow, labelSceneInRole, none,
  patchCall, readTextOnGround, renderBackCall, requireMetal, runShow, scenarioOf, snapshotOf, useBuiltShow, useEvidenceFolders, verdictCall,
} from './helpers.ts';

const bin = useBuiltShow();
const folder = useEvidenceFolders();
const [FAULT, TWIN] = [docId(1), docId(2)];
const [FAULT_CLAIM, TWIN_CLAIM] = [claimId(1), claimId(2)];

describe(`${CRITERION} text under 4.5:1`, () => {
  it(`${CRITERION} a label the WCAG 2 ratio reads under 4.5:1 fails render.contrast with a code, naming it, and a fix as patch ops that brings it to 4.5:1 or more, and its clean twin at 4.5:1 or more passes`, () => {
    requireMetal();
    const evidence = folder();
    const docs = { [FAULT]: labelSceneInRole('muted'), [TWIN]: labelSceneInRole('ink') };
    const claims = { [FAULT_CLAIM]: FAULT, [TWIN_CLAIM]: TWIN };
    const [faultDrawn, twinDrawn, faultVerdict, twinVerdict] = runShow(bin(), scenarioOf(evidence, docs, claims, [
      renderBackCall(FAULT, 0), renderBackCall(TWIN, 0), verdictCall(FAULT_CLAIM), verdictCall(TWIN_CLAIM),
    ]));
    const fault = readTextOnGround(snapshotOf(evidence, faultDrawn!, 0, 'render-back of the muted label'), 'the muted label');
    const twin = readTextOnGround(snapshotOf(evidence, twinDrawn!, 0, 'render-back of the ink label'), 'the ink label');
    expect(fault.ratio, `the muted label reads under ${WCAG_MIN}:1 by WCAG 2: ${describeReading(fault)}`).toBeLessThan(WCAG_MIN);
    expect(twin.ratio, `the ink label reads ${WCAG_MIN}:1 or more by WCAG 2: ${describeReading(twin)}`).toBeGreaterThanOrEqual(WCAG_MIN);

    const faultRow = contrastRowOf(faultVerdict!, FAULT_CLAIM, 'the muted label');
    const twinRow = contrastRowOf(twinVerdict!, TWIN_CLAIM, 'the ink label');
    gateRow(faultRow, 'render.contrast on the muted label');
    gateRow(twinRow, 'render.contrast on the ink label');
    const { failures, ops } = faultFix(faultRow, `the muted label at ${fault.ratio.toFixed(2)}:1`);
    none([...failures, ...cleanFailures(twinRow, `the ink label at ${twin.ratio.toFixed(2)}:1`)], 'render.contrast agrees with the WCAG 2 ratio');

    const fixEvidence = folder();
    const [applied, fixedDrawn] = runShow(bin(), scenarioOf(fixEvidence, { [FAULT]: labelSceneInRole('muted') }, {}, [
      patchCall(FAULT, 0, ops), renderBackCall(FAULT, 1),
    ]));
    expect(applied!['outcome'], `the fix ${brief(ops, 600)} applies as alpha's patch: ${brief(applied)}`).toBe('applied');
    const fixed = readTextOnGround(snapshotOf(fixEvidence, fixedDrawn!, 1, 'render-back after the fix'), 'the label after its fix');
    expect(fixed.ratio, `after the fix ${brief(ops, 600)} the label reads ${WCAG_MIN}:1 or more by WCAG 2: ${describeReading(fixed)}`).toBeGreaterThanOrEqual(WCAG_MIN);
  }, TIMEOUT);

  it(`${CRITERION} the planted ${PLANTED_MIN_3}, which holds text to 3:1, passes a label the WCAG 2 ratio reads between 3:1 and 4.5:1, so render.contrast misses text under 4.5:1`, () => {
    requireMetal();
    const evidence = folder();
    const [drawn, verdict] = runShow(bin(), scenarioOf(evidence, { [FAULT]: labelSceneInRole('muted') }, { [FAULT_CLAIM]: FAULT }, [
      renderBackCall(FAULT, 0), verdictCall(FAULT_CLAIM),
    ], PLANTED_MIN_3));
    const fault = readTextOnGround(snapshotOf(evidence, drawn!, 0, `render-back of the muted label under ${PLANTED_MIN_3}`), 'the muted label');
    expect(fault.ratio >= 3 && fault.ratio < WCAG_MIN, `the muted label reads between 3:1 and ${WCAG_MIN}:1 by WCAG 2, where ${PLANTED_MIN_3} and the criterion disagree: ${describeReading(fault)}`).toBe(true);
    const row = contrastRowOf(verdict!, FAULT_CLAIM, `the muted label under ${PLANTED_MIN_3}`);
    gateRow(row, `render.contrast on the muted label under ${PLANTED_MIN_3}`);
    expect(faultFix(row, `the muted label under ${PLANTED_MIN_3}`).failures.length, `under ${PLANTED_MIN_3} render.contrast misses the muted label at ${fault.ratio.toFixed(2)}:1: ${brief(row.raw)}`).toBeGreaterThan(0);
  }, TIMEOUT);
});
