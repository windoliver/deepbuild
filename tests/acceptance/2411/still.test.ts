import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { DOC, FLICKS, deepShow, exported, liveView, none, requireMetal, seconds, sheetFailure, useBins, useDir } from './helpers.ts';

const bin = useBins();
const dir = useDir();
const AT = FLICKS;

describe('#2411 a still draws the paper\'s sheet as the live view does', () => {
  it('a png still exported at 1 s of a document on paper with tooth and age, under a camera dollying across it, equals the live view\'s frame at 1 s by pixel hash', () => {
    requireMetal();
    const live = liveView(bin('deep-gpu'), dir(), [AT]);
    const out = join(dir(), 'still');
    const [reply] = deepShow(bin('deep-show'), join(dir(), 'evidence'), [
      { call: 'export', doc: DOC, out, range: { still: { t: AT } }, video: { codec: 'png_seq' } },
    ]);
    const frames = exported(reply!, out, `the still at ${seconds(AT)}`);
    expect(frames.length, 'the still export wrote one PNG').toBe(1);
    const failure = sheetFailure(`the still at ${seconds(AT)}`, frames[0]!, live.get(AT)!);
    none(failure ? [failure] : [], 'the still draws the paper\'s sheet as the live view does');
  });
});
