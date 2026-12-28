import { describe, expect, it } from 'vitest';
import { atQuarter, blocked, documentLookStillsMatchingWindow, requireMetal, seconds, sheetFailure, useBins, useDir, windowShotLook } from './helpers.ts';

const bin = useBins();
const dir = useDir();
const TIMES = [atQuarter(2), atQuarter(4), atQuarter(6)];

describe('#5244 planted twin: a film that draws the document look\'s paper where its shot names its own', () => {
  it('stills that draw the document look\'s paper, as the app window draws it when the shot names no look, are rejected against the app window\'s frames of the shot that names its own look', () => {
    requireMetal();
    const twin = documentLookStillsMatchingWindow(bin, dir(), TIMES);
    const window = windowShotLook(bin('deep-gpu'), dir(), TIMES);
    const accepted = TIMES.filter((t) => sheetFailure(`the twin's still at ${seconds(t)}`, twin.get(t)!, window.get(t)!) === null);
    if (accepted.length > 0) blocked(`the comparison accepts the document look's paper as the shot's at ${accepted.map(seconds).join(', ')}, so it can't tell the twin from a right program`);
    expect(accepted, 'the twin is rejected at every time').toEqual([]);
  });
});
