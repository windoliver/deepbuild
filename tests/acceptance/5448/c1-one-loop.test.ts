import { describe, expect, it } from 'vitest';
import { TIMEOUT, atMostOnePerFrame, none, playing, usePiece, inPage, type Span } from './helpers.ts';

const { withPage } = usePiece();
const ONCE = ['timeupdate', 'raf', 'pad'] as const;

describe('#5448.a081f275 one playback loop', () => {
  it('#5448.a081f275 after ready, two consecutive play() calls give one timeupdate per animation frame, as one call does, and a single ended', async () => {
    await withPage('two play() calls', async (page) => {
      const r = await inPage<{ single: Span; double: Span; tail: Span; ended: number; t: number; duration: number; paused: boolean }>(page.tab, `
        p.currentTime = 1; p.play(); await s.settle(5);
        const single = await s.window(30);
        p.pause(); await s.settle(3);
        p.currentTime = 1; p.play(); p.play(); await s.settle(3);
        const double = await s.window(30);
        p.currentTime = p.duration - 0.5;
        const from = s.frames.length;
        await s.until(() => s.count('ended') > 0, 6000);
        await s.settle(10);
        const tail = s.read(from, s.frames.length);
        return { single, double, tail, ended: s.count('ended'), t: p.currentTime, duration: p.duration, paused: p.paused };
      `);
      none([...playing(r.single, 'one play()'), ...atMostOnePerFrame(r.single, ONCE, 'one play()')], 'one play() call: one playback update per animation frame');
      none([...playing(r.double, 'two play() calls'), ...atMostOnePerFrame(r.double, ONCE, 'two play() calls')], 'two play() calls: one playback update per animation frame, as one call gives');
      none(atMostOnePerFrame(r.tail, ['timeupdate'], 'two play() calls, played to the end'), 'two play() calls: one playback update per animation frame up to the end');
      expect(r.ended, 'two play() calls played to the end fire ended exactly once').toBe(1);
      expect(r.t, 'the ended player holds its clock at its duration').toBe(r.duration);
      expect(r.paused, 'the ended player reads paused').toBe(true);
    });
  }, TIMEOUT);

  it('#5448.a081f275 a pause and resume within one frame leaves a single playback loop', async () => {
    await withPage('pause and resume within a frame', async (page) => {
      const r = await inPage<{ before: Span; between: Span; inside: Span }>(page.tab, `
        p.currentTime = 1; p.play(); await s.settle(5);
        const before = await s.window(20);
        p.pause(); p.play();
        const between = await s.window(30);
        p.pause(); p.currentTime = 1; p.play(); await s.settle(3);
        await s.after(1); p.pause(); p.play(); await s.between();
        const inside = await s.window(30);
        p.pause(); await s.settle(3);
        return { before, between, inside };
      `);
      none([...playing(r.before, 'one play()'), ...atMostOnePerFrame(r.before, ONCE, 'one play()')], 'one play() call: one playback update per animation frame');
      none([...playing(r.between, 'pause() and play() between two frames'), ...atMostOnePerFrame(r.between, ONCE, 'pause() and play() between two frames')], 'a pause and resume between two frames leaves one playback loop');
      none([...playing(r.inside, 'pause() and play() inside a frame'), ...atMostOnePerFrame(r.inside, ONCE, 'pause() and play() inside a frame')], 'a pause and resume inside a frame callback leaves one playback loop');
    });
  }, TIMEOUT);
});
