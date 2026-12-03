import { realpathSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { isObject } from '../499/video/helpers.ts';
import {
  ITEM, TIMEOUT, WORKER, boardNaming, buildStartLogger, describeAnswer, describeStarts, realMovie, sessionWithStartLog, useRenderBinary, useTemp, workerStarts, type Movie,
} from './helpers.ts';

const renderBin = useRenderBinary();
const temp = useTemp('ac4');
const ASSET_PATH = `items/${ITEM}/params/asset`;

let made: { dir: string; logger: string; movie: Movie } | undefined;
function fixture(): { dir: string; logger: string; movie: Movie } {
  if (made === undefined) {
    const dir = temp();
    made = { dir, logger: buildStartLogger(dir), movie: realMovie(dir) };
  }
  return made;
}

function expectRefusedWithNoWorker(name: string, what: string): void {
  const bin = renderBin();
  const { dir, logger, movie } = fixture();
  const run = sessionWithStartLog(bin, logger, dir, boardNaming(name, movie.sha), movie.store, what);
  const workers = workerStarts(run);
  expect(workers, `${what}: no ${WORKER} child is started; started ${describeStarts(workers)}`).toEqual([]);
  const answer = run.answer;
  expect(isObject(answer) && answer['ok'] === false, `${what}: the answer refuses; got ${describeAnswer(answer)}`).toBe(true);
  expect(isObject(answer) ? answer['path'] : undefined, `${what}: the refusal names the item's asset; got ${describeAnswer(answer)}`).toBe(ASSET_PATH);
}

describe('AC4 #2140.ee6595b6 the live view opens a video only by a name that is a hash', () => {
  it('AC4 #2140.ee6595b6 an image item whose asset is an absolute path to a real movie is refused and starts no decode-worker-live child', () => {
    const { movie } = fixture();
    expectRefusedWithNoWorker(movie.path, 'session whose item names the movie by its absolute path');
  }, TIMEOUT);

  it('AC4 #2140.ee6595b6 an image item whose asset is a relative path out of the store to a real movie is refused and starts no decode-worker-live child', () => {
    expectRefusedWithNoWorker('../private.mp4', 'session whose item names the movie by ../private.mp4 from the store');
  }, TIMEOUT);

  it('AC4 #2140.ee6595b6 the same movie named by its hash in the store plays, and its decode-worker-live child is started on the store file', () => {
    const bin = renderBin();
    const { dir, logger, movie } = fixture();
    const what = 'session whose item names the movie by its hash';
    const run = sessionWithStartLog(bin, logger, dir, boardNaming(movie.sha, movie.sha), movie.store, what);
    const answer = run.answer;
    expect(isObject(answer) && answer['ok'] === true, `${what}: the frame is drawn; got ${describeAnswer(answer)}`).toBe(true);
    const workers = workerStarts(run);
    expect(workers.length, `${what}: one decode-worker-live child is started; started ${describeStarts(workers)}`).toBe(1);
    expect(realpathSync(workers[0]!.argv[2] ?? ''), `${what}: the worker opens the store's file named by the hash`).toBe(realpathSync(join(movie.store, movie.sha)));
  }, TIMEOUT);
});
