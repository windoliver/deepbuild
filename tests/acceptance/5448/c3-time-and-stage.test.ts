import { describe, expect, it } from 'vitest';
import { TIMEOUT, inPage, none, usePiece } from './helpers.ts';

const { withPage } = usePiece();
const SEEK = 11.5;
const DURATION = 16;
const STAGES = [['opening', 0], ['rising', 4], ['summit', 8], ['descent', 12]] as const;

interface Read { t: number; stage: string | null; paused: boolean }
interface Ran extends Read { from: number; span: number; changes: (string | null)[] }
interface Result { atReady: Read & { duration: number }; played: Ran; held: Read & { from: number }; sought: Read & { changes: (string | null)[] }; soughtHeld: Read; resumed: Ran }

const stageAt = (t: number): string => STAGES.filter(([, at]) => at <= t).pop()![0];
const crossed = (from: number, to: number): string[] => STAGES.filter(([, at]) => at > from && at <= to).map(([id]) => id);

const advanceFailures = (r: Ran, where: string): string[] => {
  const moved = r.t - r.from;
  const want = Math.min(r.from + r.span, DURATION) - r.from;
  const slack = 0.05 + 0.1 * want;
  return Math.abs(moved - want) <= slack ? [] : [`${where}: the clock moved ${moved.toFixed(4)} s over ${r.span.toFixed(4)} s of animation frames since play(), want ${want.toFixed(4)} s within ${slack.toFixed(4)} s`];
};

const ranFailures = (r: Ran, where: string): string[] => {
  const f = advanceFailures(r, where);
  const ended = r.t >= DURATION;
  if (r.paused !== ended) f.push(`${where}: at ${r.t} s the player reads paused ${r.paused}, want ${ended}`);
  if (r.stage !== stageAt(r.t)) f.push(`${where}: at ${r.t} s the stage is ${r.stage}, want ${stageAt(r.t)}`);
  const want = crossed(r.from, r.t);
  if (JSON.stringify(r.changes) !== JSON.stringify(want)) f.push(`${where}: from ${r.from} s to ${r.t} s stagechange gave [${r.changes.join(', ')}], want [${want.join(', ')}]`);
  return f;
};

describe('#5448.a0535cd7 play, pause, seek and resume keep time and stage', () => {
  it('#5448.a0535cd7 a single play, pause, seek and resume keeps the documented clock, paused state and stages', async () => {
    await withPage('play, pause, seek and resume', async (page) => {
      const r = await inPage<Result>(page.tab, `
        const read = () => ({ t: p.currentTime, stage: p.stage, paused: p.paused });
        const r = { atReady: { ...read(), duration: p.duration } };
        let c = s.count('stagechange');
        let from = p.currentTime; let start = performance.now(); p.play();
        await s.until(() => p.currentTime >= 1, 6000);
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
        await s.until(() => p.currentTime >= 12.25, 6000);
        r.resumed = { ...read(), from, span: (s.frames[s.frames.length - 1] - start) / 1000, changes: s.since('stagechange', c).map((e) => e.stage) };
        p.pause(); await s.settle(3);
        return r;
      `);
      expect(r.atReady, 'once ready: the clock at the start, paused, on the first stage, 16 s long').toEqual({ t: 0, stage: 'opening', paused: true, duration: DURATION });
      expect(r.played.t, 'play() from the start moves the clock to at least 1 s').toBeGreaterThanOrEqual(1);
      none(ranFailures(r.played, 'played from the start'), 'play() advances the clock by the elapsed host time, with the paused state and stages its time gives');
      expect({ t: r.held.t, paused: r.held.paused }, 'paused for 90 frames: the clock holds where pause() left it').toEqual({ t: r.held.from, paused: true });
      expect(r.sought, `setting currentTime to ${SEEK} s while paused: the clock reads it, the stage is summit, one stagechange, still paused`).toEqual({ t: SEEK, stage: 'summit', paused: true, changes: ['summit'] });
      expect(r.soughtHeld, 'the sought player holds its clock and stage while paused').toEqual({ t: SEEK, stage: 'summit', paused: true });
      expect(r.resumed.t, `play() after the seek moves the clock past 12 s`).toBeGreaterThanOrEqual(12.25);
      none(ranFailures(r.resumed, `resumed at ${SEEK} s`), 'play() after a pause and a seek resumes from the sought time by the elapsed host time, never counting the paused span, and crosses into descent once');
    });
  }, TIMEOUT);
});
