import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { DOC, FPS, atQuarter, deepShow, documentLookStillsMatchingWindow, exported, none, requireMetal, seconds, sheetFailure, stills, useBins, useDir, windowShotLook } from './helpers.ts';

const bin = useBins();
const dir = useDir();
const FROM = 2;
const TO = 6;
const STILL = atQuarter(4);
const TIMES = Array.from({ length: TO - FROM }, (_, i) => atQuarter(FROM + i));

describe('#5244 a still and an export frame draw the paper of the look a film\'s shot names', () => {
  it('a png still at 1 s and each png_seq frame of [0.5 s, 1.5 s) at 4 fps, of a 2D film whose one shot names its own drawing look, equal the app window\'s film2d frames at those times by pixel hash', () => {
    requireMetal();
    documentLookStillsMatchingWindow(bin, dir(), TIMES);
    const window = windowShotLook(bin('deep-gpu'), dir(), TIMES);
    const still = stills(bin('deep-show'), dir(), 'shot-look', [STILL]).get(STILL)!;
    const out = join(dir(), 'frames');
    const [reply] = deepShow(bin('deep-show'), join(dir(), 'evidence-frames'), 'shot-look', [
      { call: 'export', doc: DOC, out, range: [atQuarter(FROM), atQuarter(TO)], frame_rate: [FPS, 1], video: { codec: 'png_seq' } },
    ]);
    const frames = exported(reply!, out, 'the png_seq export of [0.5 s, 1.5 s)');
    expect(frames.length, `the export holds the ${TIMES.length} frames of [0.5 s, 1.5 s) at ${FPS} fps`).toBe(TIMES.length);
    const failures = [
      sheetFailure(`the still at ${seconds(STILL)}`, still, window.get(STILL)!),
      ...TIMES.map((t, k) => sheetFailure(`export frame ${k}, at ${seconds(t)}`, frames[k]!, window.get(t)!)),
    ].filter((f): f is string => f !== null);
    none(failures, 'the still and every export frame draw the shot\'s own paper as the app window does');
  });
});
