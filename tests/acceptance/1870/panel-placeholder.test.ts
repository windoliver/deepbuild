import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { agentLayer, BIG_BOX, ID, isObject, layerProblem, MIN, present, requireMac, runScreen, scenario, shown, useDir, useShow } from './helpers.ts';

const bin = useShow();
const dir = useDir();

describe(`AC3 ${ID.panel} the big-box document in the app's canvas panel draws the placeholder, its window reply naming out_of_range for its layer`, () => {
  it("AC3 deep-show screen's reply names out_of_range for the big-box document's writer layer", () => {
    requireMac();
    const answer = runScreen(bin(), scenario(dir(), [present(BIG_BOX), { call: 'screen' }]), join(dir(), 'window.png'), 'big box in panel main');
    const replies = Array.isArray(answer['replies']) ? answer['replies'] : [];
    const [shownReply, bands] = replies;
    expect(isObject(shownReply) && shownReply['outcome'], `the lightless document passes its check and is presented: ${shown(shownReply)}`).toBe('presented');
    const layer = agentLayer(isObject(bands) ? bands : {});
    expect(layerProblem(answer, layer), `the window's reply for layer ${layer}`).toBeNull();
  }, 30 * MIN);
});
