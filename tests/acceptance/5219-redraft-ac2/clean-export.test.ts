import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { AC2, MIN, cleanExportScenario, exportedReply, pngSha256sUnder, receiptFrameHashes, runShow, useDir, useShow } from './helpers.ts';

const bin = useShow();
const dir = useDir();

const BASE_FRAME_HASHES: string[] = ['ecaf6e215a0616ee4203c72443fa8346d1e4f7284f490e9238a1c03ec87a9848'];
const BASE_PNG_SHA256S: Record<string, string> = { '000000.png': '403ce03cb0639e46a43423cd1ebf70093bc6c1e3eb19767aabc1ea0d942510b0' };

describe(`${AC2} a clean 3D export keeps the merge base's frame hashes`, () => {
  it('AC2 the clean one-box still is exported with the receipt frame hashes measured at 492efe4b90', () => {
    const reply = exportedReply(runShow(bin(), cleanExportScenario(dir())));
    expect(receiptFrameHashes(reply), "the receipt's frame_hashes are the merge base's").toEqual(BASE_FRAME_HASHES);
  }, 30 * MIN);

  it('AC2 the clean one-box still writes the PNG files measured at 492efe4b90, by name and SHA-256', () => {
    exportedReply(runShow(bin(), cleanExportScenario(dir())));
    expect(pngSha256sUnder(join(dir(), 'still')), "each PNG the export wrote, by name and SHA-256, is the merge base's").toEqual(BASE_PNG_SHA256S);
  }, 30 * MIN);
});
