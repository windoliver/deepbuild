import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { AC, TIMEOUT, blocked, liveViewProblem, movie320, putStore, sessionLine, sessionWatchingWorkers, show, useBinary, useTemp, videoDocument } from './helpers.ts';

const renderBin = useBinary('deep-canvas-render');
const temp = useTemp('asset');

describe(`${AC[4]} the live view opens a video only by a name that is a hash`, () => {
  it(`${AC[4]} a live session whose image item names an absolute path to a real movie as its asset is refused at items/v/params/asset and starts no decode-worker-live; the same movie named by its hash starts one`, async () => {
    const pre = liveViewProblem(null);
    if (pre) blocked(pre);
    const dir = temp();
    const movie = join(dir, 'private.mp4');
    movie320(movie);
    const store = join(dir, 'store');
    const sha = putStore(store, readFileSync(movie));
    const box: [number, number, number, number] = [0, 0, 320, 240];

    const byPath = await sessionWatchingWorkers(renderBin(), join(dir, 'by-path'), [sessionLine(videoDocument(movie, sha, box), store)], 500);
    const problem = liveViewProblem(byPath.answers[0]!);
    if (problem) blocked(problem);
    const answer = byPath.answers[0]!;
    expect(answer['ok'], `the frame is refused: ${show(answer)}`).toBe(false);
    expect(answer['path'], `the refusal names the asset: ${show(answer)}`).toBe('items/v/params/asset');
    expect(byPath.workersStarted, `no decode-worker-live was started for the path-named asset; started: ${byPath.workersStarted.join(' | ')}`).toEqual([]);

    const byHash = await sessionWatchingWorkers(renderBin(), join(dir, 'by-hash'), [sessionLine(videoDocument(sha, sha, box), store)], 500);
    expect(byHash.answers[0]!['ok'], `the hash-named movie plays: ${show(byHash.answers[0])}`).toBe(true);
    expect(byHash.workersStarted.length, 'the watch sees the decode-worker-live a hash-named movie starts').toBe(1);
  }, TIMEOUT);
});
