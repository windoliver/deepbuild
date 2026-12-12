import { describe, expect, it } from 'vitest';
import { TIMEOUT, inPage, none, usePiece } from './helpers.ts';

const { open, close } = usePiece();
const SEEK = 11.5;

interface Read { t: number; stage: string | null; paused: boolean }
interface Ran extends Read { from: number; span: number; changes: (string | null)[] }
interface Result { atReady: Read & { duration: number }; played: Ran; held: Read & { from: number }; sought: Read & { changes: (string | null)[] }; soughtHeld: Read; resumed: Ran }

const advanceFailures = (r: Ran, where: string): string[] => {
  const moved = r.t - r.from;
  const slack = 0.05 + 0.1 * r.span;
  return Math.abs(moved - r.span) <= slack ? [] : [`${where}: the clock moved ${moved.toFixed(4)} s over ${r.span.toFixed(4)} s of animation frames since play(), more than ${slack.toFixed(4)} s apart`];
};

describe('#5448.a0535cd7 play, pause, seek and resume keep time and stage', () => {
  it('#5448.a0535cd7 a single play, pause, seek and resume keeps the documented clock, paused state and stages', async () => {
    const page = await open('play, pause, seek and resume');
    const r = await inPage<Result>(page.tab, `
      const read = () => ({ t: p.currentTime, stage: p.stage, paused: p.paused });
      const r = { atReady: { ...read(), duration: p.duration } };
      let c = s.count('stagechange');
      let from = p.currentTime; let start = performance.now(); p.play();
      await s.settle(60);
      r.played = { ...read(), from, span: (s.frames[s.frames.length - 1] - start) / 1000, changes: s.since('stagechange', c).map((e) => e.stage) };
      p.pause(); from = p.currentTime;
      await s.settle(90);
      r.held = { ...read(), from };
      c = s.count('stagechange');
      p.currentTime = ${SEEK};
      r.sought = { ...read(), changes: s.since('stagechange', c).map((e) => e.stage) };
      await s.settle(30);
      r.soughtHeld = read();
      c = s.count('stagechange');
      from = p.currentTime; start = performance.now(); p.play();
      await s.settle(90);
      r.resumed = { ...read(), from, span: (s.frames[s.frames.length - 1] - start) / 1000, changes: s.since('stagechange', c).map((e) => e.stage) };
      p.pause(); await s.settle(3);
      return r;
    `);
    expect(r.atReady, 'once ready: the clock at the start, paused, on the first stage, 16 s long').toEqual({ t: 0, stage: 'opening', paused: true, duration: 16 });
    none(advanceFailures(r.played, 'played from the start'), 'play() advances the clock by the elapsed host time');
    expect({ paused: r.played.paused, stage: r.played.stage, changes: r.played.changes }, 'playing about a second from the start: not paused, still on the first stage, no stage change').toEqual({ paused: false, stage: 'opening', changes: [] });
    expect({ t: r.held.t, paused: r.held.paused }, 'paused for 90 frames: the clock holds where pause() left it').toEqual({ t: r.held.from, paused: true });
    expect(r.sought, `setting currentTime to ${SEEK} s while paused: the clock reads it, the stage is summit, one stagechange, still paused`).toEqual({ t: SEEK, stage: 'summit', paused: true, changes: ['summit'] });
    expect(r.soughtHeld, 'the sought player holds its clock and stage while paused').toEqual({ t: SEEK, stage: 'summit', paused: true });
    none(advanceFailures(r.resumed, `resumed at ${SEEK} s`), 'play() after a pause and a seek resumes from the sought time by the elapsed host time, never counting the paused span');
    expect({ paused: r.resumed.paused, stage: r.resumed.stage, changes: r.resumed.changes }, 'resumed past 12 s: playing, on the descent stage, after one stage change').toEqual({ paused: false, stage: 'descent', changes: ['descent'] });
    await close(page);
  }, TIMEOUT);
});
