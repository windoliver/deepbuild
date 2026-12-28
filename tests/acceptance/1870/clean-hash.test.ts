import { describe, expect, it } from 'vitest';
import { CLEAN_BOX, ID, MIN, present, presentWithPixels, renderBack, requireMac, runShow, scenario, shown, snapshotOf, useDir, useShow, type JsonObject } from './helpers.ts';

const bin = useShow();
const dir = useDir();

const BASE_PIXEL_HASH = 'f059033a28adfc1116a123b48018458ee610b8b2ee3880564585f2bd86d8412f';

function cleanPixelHash(evidence: string, reply: JsonObject, what: string): string {
  const issues = Array.isArray(reply['issues']) ? reply['issues'] : [];
  expect(issues, `${what} raises nothing: ${shown(reply)}`).toEqual([]);
  expect(reply['outcome'], `${what} is presented: ${shown(reply)}`).toBe('presented');
  const snap = snapshotOf(evidence, reply);
  if (typeof snap === 'string') return expect.fail(`${what} ${snap}`);
  return snap.pixelHash;
}

describe(`AC5 ${ID.clean} a clean 3D render-back raises nothing and is presented with the merge base's pixel hash`, () => {
  it('AC5 render_back of the clean one-box document is presented with the pixel hash measured at f982cff48a', () => {
    requireMac();
    const [, back] = runShow(bin(), scenario(dir(), [present(CLEAN_BOX), renderBack()]), 'clean box, render_back');
    const hash = cleanPixelHash(dir(), back!, 'render_back of rev 1');
    expect(hash, `render_back's pixel hash ${hash} is the merge base's`).toBe(BASE_PIXEL_HASH);
  }, 30 * MIN);

  it('AC5 deep_show asking for pixels of the clean one-box document is presented with the pixel hash measured at f982cff48a', () => {
    requireMac();
    const [presented] = runShow(bin(), scenario(dir(), [presentWithPixels(CLEAN_BOX)]), 'clean box, deep_show with pixels');
    const hash = cleanPixelHash(dir(), presented!, 'deep_show with pixels');
    expect(hash, `deep_show's pixel hash ${hash} is the merge base's`).toBe(BASE_PIXEL_HASH);
  }, 30 * MIN);
});
