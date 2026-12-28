import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  AC, TIMEOUT, blocked, liveViewProblem, movie320, putStore, sessionLine, sessionWatchingWorkers, show, useBinary, useTemp, videoDocument, zeroSizedSampleEntry,
} from './helpers.ts';

const renderBin = useBinary('deep-canvas-render');
const temp = useTemp('zombie');

describe(`${AC[5]} a video player that fails to start waits for its worker`, () => {
  it(`${AC[5]} two frames asked of a movie whose sample entry is 0 × 0, in an item with no box, are refused asset_undecodable after a decode-worker-live started each time, and the render process keeps no defunct child`, async () => {
    const pre = liveViewProblem(null);
    if (pre) blocked(pre);
    const dir = temp();
    const good = join(dir, 'good.mp4');
    movie320(good);
    const zero = join(dir, 'zero-sample-entry.mp4');
    zeroSizedSampleEntry(good, zero);
    const store = join(dir, 'store');
    const sha = putStore(store, readFileSync(zero));
    const line = sessionLine(videoDocument(sha, sha, null), store);

    const run = await sessionWatchingWorkers(renderBin(), join(dir, 'zero'), [line, line], 1000);
    const problem = liveViewProblem(run.answers[0]!);
    if (problem) blocked(problem);
    for (const [i, a] of run.answers.entries()) {
      expect([a['ok'], a['code'], a['path']], `answer ${i + 1} refuses the asset as undecodable: ${show(a)}`).toEqual([false, 'asset_undecodable', 'items/v/params/asset']);
    }
    expect(run.workersStarted.length, `Player::start started a decode-worker-live for each frame asked: ${run.workersStarted.join(' | ')}`).toBe(2);
    expect(run.workersStarted.every((w) => / 0 0$/.test(w)), `each worker was asked for the source's size (no box): ${run.workersStarted.join(' | ')}`).toBe(true);
    const zombies = run.children.filter((c) => c.stat.startsWith('Z'));
    expect(zombies, `no defunct child of the render process remains after the failed starts: ${zombies.map((z) => `${z.pid} ${z.stat} ${z.args}`).join(' | ')}`).toEqual([]);
  }, TIMEOUT);
});
