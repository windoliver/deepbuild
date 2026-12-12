import { describe, expect, it } from 'vitest';
import { TIMEOUT, atMostOnePerFrame, drawsWithin, inPage, inputListeners, mostPerFrame, none, playing, still, usePiece, type Span } from './helpers.ts';

const { withPage } = usePiece();
const QUIET = ['timeupdate', 'raf', 'submit', 'pad'] as const;
const ONCE = ['timeupdate', 'raf', 'pad'] as const;

describe('#5448.cf434541 paused or detached players stop, and a remounted player stays one', () => {
  it('#5448.cf434541 a paused, ended or detached player schedules no frame, draw, pad poll or time update, and plays again once reattached', async () => {
    await withPage('paused, ended and detached', async (page) => {
    const r = await inPage<{ paused: Span; held: [number, number]; ended: Span; endedCount: number; detached: Span; ready: boolean; back: Span }>(page.tab, `
      p.currentTime = 1; p.play(); await s.settle(5);
      p.pause(); await s.settle(3);
      const t0 = p.currentTime;
      const paused = await s.window(30);
      const held = [t0, p.currentTime];
      p.currentTime = p.duration - 0.25; p.play();
      await s.until(() => s.count('ended') > 0, 6000);
      await s.settle(3);
      const ended = await s.window(30);
      p.currentTime = 1; p.play(); await s.settle(5);
      s.detach(); await s.settle(3);
      const detached = await s.window(30);
      s.attach();
      const ready = await s.until(() => p.ready === true, 600);
      p.currentTime = 1; p.play(); await s.settle(3);
      const back = await s.window(30);
      p.pause(); await s.settle(3);
      return { paused, held, ended, endedCount: s.count('ended'), detached, ready, back };
    `);
    none(still(r.paused, QUIET, 'paused'), 'a paused player requests no animation frame and draws, polls and updates nothing');
    expect(r.held[1], 'a paused player holds its clock').toBe(r.held[0]);
    expect(r.endedCount, 'the player played to its end once').toBe(1);
    none(still(r.ended, QUIET, 'ended'), 'an ended player requests no animation frame and draws, polls and updates nothing');
    none(still(r.detached, QUIET, 'detached while playing'), 'a player detached while it plays requests no animation frame and draws, polls and updates nothing');
    expect(r.ready, 'the same element reattached is ready again').toBe(true);
    none([...playing(r.back, 'reattached and played'), ...atMostOnePerFrame(r.back, ONCE, 'reattached and played')], 'the reattached player plays with one playback update per animation frame');
    });
  }, TIMEOUT);

  it('#5448.cf434541 removing and reattaching the same element five times leaves no global input listener behind, adds none, and keeps one playback update per frame', async () => {
    await withPage('five remounts', async (page) => {
    const atReady = await inputListeners(page.tab);
    const f: string[] = [];
    for (let k = 1; k <= 5; k += 1) {
      await inPage(page.tab, `s.detach(); await s.settle(2); return null;`);
      const detached = await inputListeners(page.tab);
      if (detached.length) f.push(`after removal ${k}, document and window still hold the input listeners ${detached.join(', ')}`);
      const w = await inPage<{ ready: boolean; played: Span }>(page.tab, `
        s.attach();
        const ready = await s.until(() => p.ready === true, 600);
        p.currentTime = 1; p.play(); await s.settle(3);
        const played = await s.window(20);
        p.pause(); await s.settle(3);
        return { ready, played };
      `);
      if (!w.ready) f.push(`after mount ${k + 1}, the element is not ready again`);
      f.push(...playing(w.played, `mount ${k + 1}`), ...atMostOnePerFrame(w.played, ONCE, `mount ${k + 1}`));
      const attached = await inputListeners(page.tab);
      if (attached.join('|') !== atReady.join('|')) f.push(`at mount ${k + 1}, document and window hold the input listeners [${attached.join(', ')}], at the first mount [${atReady.join(', ')}]`);
    }
    none(f, 'five removals and reattachments of one element: nothing left behind, nothing accumulated, one playback loop');
    });
  }, TIMEOUT);

  it('#5448.cf434541 with a frame already queued, pause, detach, reattach and resume give one draw, pad poll and time update per frame for three frames', async () => {
    await withPage('a late frame after detach', async (page) => {
    const r = await inPage<{ steady: Span; late: Span; after: Span }>(page.tab, `
      p.currentTime = 1; p.play(); await s.settle(5);
      const steady = await s.window(30);
      const a = s.frames.length;
      p.pause(); s.detach(); s.attach(); p.play();
      await s.settle(3);
      const late = s.read(a, s.frames.length);
      const after = await s.window(30);
      p.pause(); await s.settle(3);
      return { steady, late, after };
    `);
    none([...playing(r.steady, 'steady playback'), ...atMostOnePerFrame(r.steady, ONCE, 'steady playback')], 'steady single playback gives one playback update per animation frame');
    expect(r.late.frames.length, 'three display frames are counted after the resume').toBe(3);
    const f = [
      ...atMostOnePerFrame(r.late, ONCE, 'the three frames after pause, detach, reattach and resume'),
      ...drawsWithin(r.late, mostPerFrame(r.steady, 'submit'), 'the three frames after pause, detach, reattach and resume'),
    ];
    if (!r.late.events.some((e) => e.kind === 'timeupdate')) f.push('the resumed player gave no playback update in the three frames after it resumed');
    f.push(...playing(r.after, 'after the late frame'), ...atMostOnePerFrame(r.after, ONCE, 'after the late frame'));
    none(f, 'a frame queued before pause, detach, reattach and resume adds no second playback loop');
    });
  }, TIMEOUT);
});
