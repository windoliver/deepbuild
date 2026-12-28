import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { join } from 'node:path';
import {
  TIMEOUT, decodeCall, decodedFrames, ffmpegPlanes, importCall, journey, reference, replies, seeded, sha256, timeProblem, uneven,
  useBinary, useTemp, videoStreamOf,
} from './helpers.ts';

const showBin = useBinary('deep-show');
const temp = useTemp('3464-frames');
const SEED = 3_464_002;
const TIMES_FROM_FRAME_RATE = 'webm_times_from_frame_rate';

describe('#3464 a WebM\'s VP9 frames decode to FFmpeg\'s planes, each at its own block\'s time', () => {
  it('#3464.1d3bb241 frame 0, the last frame and 10 seeded frames decode to the planes of a decode from the start and of FFmpeg\'s decode', () => {
    const bin = showBin();
    const dir = temp();
    const path = journey();
    const ref = reference(path);
    const last = ref.pts.length - 1;
    const picked = [0, ...seeded(SEED, 10, last), last];
    const whole = join(dir, 'whole');
    const [seek, start] = replies(bin, join(dir, 'evidence'), [decodeCall(path, join(dir, 'picked'), picked), decodeCall(path, whole)], 'decoding the picked frames, then every frame from the start');
    const sought = decodedFrames(seek!, 'decoding the picked frames');
    const fromStart = decodedFrames(start!, 'decoding every frame from the start').map((f) => sha256(readFileSync(join(whole, String(f['file'])))));
    const theirs = ffmpegPlanes(path, ref.size);
    expect(theirs.length, 'FFmpeg decodes one picture per frame its demuxer reads').toBe(ref.pts.length);
    expect(fromStart.length, 'the decode from the start gives every frame').toBe(ref.pts.length);
    expect(sought.length, 'the decode names one picture per frame asked for').toBe(picked.length);
    const wrong = picked.flatMap((k, i) => {
      const planes = sought[i]!['planes'];
      return planes === fromStart[k] && planes === theirs[k] ? [] : [`frame ${k}: ${String(planes)} sought, ${fromStart[k]} from the start, ${theirs[k]} by FFmpeg`];
    });
    expect(wrong, `each picked frame (${picked.join(', ')}) has one set of planes`).toEqual([]);
  }, TIMEOUT);

  it('#3464.1d3bb241 on a WebM whose blocks are unevenly spaced each frame keeps its block\'s time, and a planted reader that takes times from the frame rate fails naming the frame', () => {
    const bin = showBin();
    const dir = temp();
    const path = uneven(dir);
    const ref = reference(path);
    const steps = new Set(ref.pts.slice(1).map((p, k) => p - ref.pts[k]!));
    expect(steps.size > 1, `the fixture's blocks are unevenly spaced (${ref.pts.join(', ')})`).toBe(true);
    const [honest] = replies(bin, join(dir, 'evidence'), [importCall(path)], 'probing the uneven WebM');
    expect(timeProblem(videoStreamOf(honest!, 'probing the uneven WebM'), ref, 'the uneven WebM'), 'each frame is at its block\'s time').toBeNull();
    const [planted] = replies(bin, join(dir, 'evidence-planted'), [importCall(path)], 'probing the uneven WebM', TIMES_FROM_FRAME_RATE);
    const failure = timeProblem(videoStreamOf(planted!, `probing the uneven WebM, planted ${TIMES_FROM_FRAME_RATE}`), ref, 'the uneven WebM');
    expect(failure ?? 'no failure: the planted reader passed', 'the check fails on the planted reader, naming the frame').toMatch(/frame \d+ is at/);
  }, TIMEOUT);
});
