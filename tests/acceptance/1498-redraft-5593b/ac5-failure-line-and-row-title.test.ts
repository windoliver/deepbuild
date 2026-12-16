import { describe, expect, it } from 'vitest';
import { FAILED_SESSION, FAILURE_LINE, OTHER_ROW_TITLE, Replica, TAG, useDrive } from './drive.ts';

const COPIED_BEFORE = 'what another app copied before the drag';

describe(`${TAG} AC5: a session page's failure line selects and copies, a row's title selects nothing`, () => {
  useDrive();

  it("a drag over another session's row title then ⌘C leaves the clipboard as it was, and a drag over the failure line on a session's page then ⌘C gives that line's text", async () => {
    const r = await Replica.launch();
    await r.openSession(FAILED_SESSION);

    await r.putOnClipboard(COPIED_BEFORE);
    await r.dragAcrossDrawnString(OTHER_ROW_TITLE);
    const afterRowTitle = await r.copyAfterHolding(COPIED_BEFORE);

    await r.openSession(FAILED_SESSION);
    await r.putOnClipboard(COPIED_BEFORE);
    await r.dragAcrossDrawnString(FAILURE_LINE);
    const afterFailureLine = await r.copyAfterHolding(COPIED_BEFORE);

    expect({ afterRowTitle, afterFailureLine }).toEqual({ afterRowTitle: COPIED_BEFORE, afterFailureLine: FAILURE_LINE });
  });
});
