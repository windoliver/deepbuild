import { afterEach, describe, expect, it } from 'vitest';
import { frames, int, serveInApp, sleep, str, textsOf, writeTimerPanel, type Served, type TreeNode } from './helpers.ts';

const served: Served[] = [];
afterEach(() => { for (const each of served.splice(0)) each.stop(); });
const open = async (dir: string, planted?: string): Promise<Served> => { const one = await serveInApp(dir, planted); served.push(one); return one; };

describe('#1492 a panel that re-renders the same thing draws nothing, run in the app\'s own process', () => {
  it('#1492.2e66f748 a test panel with a 1 Hz timer and an unchanged tree draws 0 frames over 60 s; a planted runtime that redraws on every render draws at least 60 and fails, naming the panel', async () => {
    const panel = writeTimerPanel(0);
    const shipped = await open(panel.dir);
    const planted = await open(panel.dir, 'redraw_every_render');
    const first = await Promise.all([shipped.send({ cmd: 'invalidate' }), planted.send({ cmd: 'invalidate' })]);
    expect(str(first[0]!['hash']), 'an invalidate reply carries the tree hash').not.toBe('');
    const since = Date.now();
    await sleep(60_000);

    const stats = await shipped.send({ cmd: 'stats' });
    expect(frames(shipped, since).length, 'the unchanged panel asked for no frame in 60 s').toBe(0);
    expect(int(stats['frames']), `frames asked for after the first draw: ${JSON.stringify(stats)}`).toBe(0);
    expect(int(stats['renders']), `the 1 Hz timer rendered the panel ${JSON.stringify(stats)}`).toBeGreaterThanOrEqual(55);
    expect(str(stats['hash']), 'the hash never moved').toBe(str(first[0]!['hash']));
    const ok = await shipped.send({ cmd: 'verdict', max_frames: 0 });
    expect(ok['status'], JSON.stringify(ok)).toBe('PASS');

    const drawn = frames(planted, since);
    expect(drawn.length, 'a runtime that redraws on every render draws at least once a second').toBeGreaterThanOrEqual(60);
    expect(new Set(drawn.map((d) => d.frame.hash)).size, 'every one of those frames drew the same tree').toBe(1);
    const bad = await planted.send({ cmd: 'verdict', max_frames: 0 });
    expect(bad['status'], JSON.stringify(bad)).toBe('FAIL');
    expect(str(bad['panel']), 'the failure names the panel').toBe(panel.id);
    expect(str(bad['reason']), `the reason names the panel and its frame count: ${JSON.stringify(bad)}`).toContain(panel.id);
    expect(str(bad['reason'])).toContain(String(int(bad['frames'])));
  }, 600_000);

  it('#1492.40149fbb a change in the tree appears within one frame', async () => {
    const panel = writeTimerPanel(3);
    const one = await open(panel.dir);
    const first = await one.send({ cmd: 'invalidate' });
    const began = Date.now();
    expect(textsOf(first['tree'] as unknown as TreeNode), 'the first tree shows the first text').toContain(panel.before);
    await sleep(5_500);

    const drawn = frames(one, began);
    expect(drawn.length, `one change, one frame request: ${JSON.stringify(drawn).slice(0, 800)}`).toBe(1);
    const [change] = drawn;
    expect(change!.frame.panel, 'the frame names its panel').toBe(panel.id);
    expect(textsOf(change!.frame.tree), 'the frame carries the changed tree').toContain(panel.after);
    expect(textsOf(change!.frame.tree), 'and not the old one').not.toContain(panel.before);
    expect(change!.frame.hash, 'under a new hash').not.toBe(str(first['hash']));
    expect(change!.at - began, 'it comes at the change, the third tick').toBeGreaterThanOrEqual(2_500);
    expect(change!.at - began, 'and within a frame of it').toBeLessThanOrEqual(3_500);
    const stats = await one.send({ cmd: 'stats' });
    expect(int(stats['frames']), 'frames asked for, none for the ticks that changed nothing').toBe(1);
    expect(int(stats['renders']), 'though the timer kept rendering').toBeGreaterThanOrEqual(5);
    expect(str(stats['hash'])).toBe(change!.frame.hash);
  }, 120_000);
});
