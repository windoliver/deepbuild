import { describe, expect, it } from 'vitest';
import { MIN, RAISES_VALIDATION, failedWithValidationProblem, outFolder, pngsUnder, runShow, shown, stillExportScenario, useDir, useShow } from './helpers.ts';

const bin = useShow();
const dir = useDir();

describe('AC1 a 3D export whose renderer raised a validation error on the device fails with validation and writes no frame', () => {
  it(`AC1 a still png_seq export of the one-box document under ${RAISES_VALIDATION} fails naming validation and leaves no PNG in its out folder`, () => {
    const [presented, exported] = runShow(bin(), stillExportScenario(dir(), RAISES_VALIDATION), `still export, planted ${RAISES_VALIDATION}`);
    expect(failedWithValidationProblem(exported!), `the export after deep_show answered ${shown(presented!)}`).toBeNull();
    const written = pngsUnder(outFolder(dir()));
    expect(written, `the failed export wrote no frame; it wrote ${written.length} PNG(s)`).toEqual([]);
  }, 30 * MIN);
});
