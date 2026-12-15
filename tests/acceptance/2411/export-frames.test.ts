import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { DOC, FPS, atQuarter, deepShow, exported, liveView, none, requireMetal, seconds, sheetFailure, useBins, useDir } from './helpers.ts';

const bin = useBins();
const dir = useDir();
const FROM = 2;
const TO = 6;
const TIMES = Array.from({ length: TO - FROM }, (_, i) => atQuarter(FROM + i));

describe('#2411 an export frame draws the paper\'s sheet as the live view does', () => {
  it('each frame of a png_seq export of [0.5 s, 1.5 s) at 4 fps, of a document on paper with tooth and age under a camera dollying across it, equals the live view\'s frame at its time by pixel hash', () => {
    requireMetal();
    const live = liveView(bin('deep-gpu'), dir(), TIMES);
    const out = join(dir(), 'frames');
    const [reply] = deepShow(bin('deep-show'), join(dir(), 'evidence'), [
      { call: 'export', doc: DOC, out, range: [atQuarter(FROM), atQuarter(TO)], frame_rate: [FPS, 1], video: { codec: 'png_seq' } },
    ]);
    const frames = exported(reply!, out, 'the png_seq export of [0.5 s, 1.5 s)');
    expect(frames.length, `the export holds the ${TIMES.length} frames of [0.5 s, 1.5 s) at ${FPS} fps`).toBe(TIMES.length);
    const failures = TIMES.map((t, k) => sheetFailure(`export frame ${k}, at ${seconds(t)}`, frames[k]!, live.get(t)!)).filter((f): f is string => f !== null);
    none(failures, 'every export frame draws the paper\'s sheet as the live view does');
  });
});
