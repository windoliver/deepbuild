import { describe, it } from 'vitest';

import {
  CRITERION, DOC, deepShowWithPixelsCall, expectPresentedRaisingNothing, expectSameHashAsMergeBase, renderBackCall, runDeepShow,
  scenario, sentOneBoxWithSun, snapshotPixelHash, storedOneBoxNoLight, TIMEOUT, useDeepShowBinary, useEvidenceDir,
} from './helpers.ts';

const deepShow = useDeepShowBinary();
const evidenceDir = useEvidenceDir();

describe(`AC5 ${CRITERION} a clean 3D render-back`, () => {
  it(`AC5 ${CRITERION} render_back of a one-box document with a whole size raises nothing and is presented with the merge base's pixel hash`, () => {
    const evidence = evidenceDir();
    const doc = DOC(1);
    const [reply] = runDeepShow(deepShow(), scenario(evidence, { [doc]: storedOneBoxNoLight(doc) }, [renderBackCall(doc, 0)]), 'render_back of a clean one-box document');
    const what = 'render_back of the clean one-box document at rev 0';
    expectPresentedRaisingNothing(reply!, what);
    expectSameHashAsMergeBase('render_back', snapshotPixelHash(evidence, reply!, what), what);
  }, TIMEOUT);

  it(`AC5 ${CRITERION} deep_show asking for pixels of a one-box document under a sun raises nothing and is presented with the merge base's pixel hash`, () => {
    const evidence = evidenceDir();
    const doc = DOC(2);
    const [reply] = runDeepShow(deepShow(), scenario(evidence, { [doc]: null }, [deepShowWithPixelsCall(doc, sentOneBoxWithSun())]), 'deep_show with pixels of a clean one-box document');
    const what = 'deep_show with pixels of the clean one-box document';
    expectPresentedRaisingNothing(reply!, what);
    expectSameHashAsMergeBase('deep_show', snapshotPixelHash(evidence, reply!, what), what);
  }, TIMEOUT);
});
