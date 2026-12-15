import { describe, expect, it } from 'vitest';
import { MIN, exportedFrameHashes, fileSha256, outFolder, pngsUnder, runShow, shown, stillExportScenario, useDir, useShow } from './helpers.ts';

const bin = useShow();
const dir = useDir();

const BASE_FRAME_HASHES = ['841fd375399d24a5225dc810413eafe9dbafd54e2d7930a9afe8155ef1c1a635'];
const BASE_PNG_SHA256 = ['8f17f4e6e9a791726094f6388b310e9a6fb39a9078a152d8e2c6d4c750fe8aad'];

describe("AC2 a clean 3D export keeps the merge base's frame hashes", () => {
  it("AC2 a still png_seq export of the clean one-box document is exported with the receipt frame hashes and PNG bytes measured at b93f8a96fe", () => {
    const [presented, exported] = runShow(bin(), stillExportScenario(dir()), 'clean still export');
    expect(exported!['outcome'], `the clean export is exported after deep_show answered ${shown(presented!)}: ${shown(exported!)}`).toBe('exported');
    expect(exportedFrameHashes(exported!), "the receipt's frame_hashes are the merge base's").toEqual(BASE_FRAME_HASHES);
    expect(pngsUnder(outFolder(dir())).map(fileSha256), "the written PNGs' SHA-256 are the merge base's").toEqual(BASE_PNG_SHA256);
  }, 30 * MIN);
});
