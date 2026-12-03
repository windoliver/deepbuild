import { describe, expect, it } from 'vitest';
import { ASSET_PATH, TAG, TIMEOUT, boardNaming, movieOutsideStore, requireRecorderSeesWorkers, runRecordingStarts, sessionLine, showStart, tilde, useRenderBinary, useStartRecorder, useTemp, workersOf } from './helpers.ts';

const renderBin = useRenderBinary();
const temp = useTemp();
const recorder = useStartRecorder(temp);

describe(`${TAG} the live view opens a video only by a name that is a hash`, () => {
  it(`${TAG} an image item naming an absolute path to a real movie is refused at its asset and starts no decode-worker-live child`, () => {
    const bin = renderBin();
    const library = recorder();
    const movie = movieOutsideStore(temp);
    requireRecorderSeesWorkers(bin, library, movie, temp);
    const run = runRecordingStarts(bin, library, sessionLine(boardNaming(movie, movie.file), movie.store), temp, 'a session naming the movie by its absolute path');
    const workers = workersOf(run);
    expect(workers.map(showStart), `no decode-worker-live child was started on ${tilde(movie.file)}; the answer was ${tilde(JSON.stringify(run.answer)).slice(0, 300)}`).toEqual([]);
    expect({ ok: run.answer['ok'], path: run.answer['path'] }, `the answer refuses the asset; got ${tilde(JSON.stringify(run.answer)).slice(0, 600)}`).toEqual({ ok: false, path: ASSET_PATH });
  }, TIMEOUT);

  it(`${TAG} the same movie named by its hash in the store plays and starts one decode-worker-live child on the store's file`, () => {
    const bin = renderBin();
    const library = recorder();
    const movie = movieOutsideStore(temp);
    const run = runRecordingStarts(bin, library, sessionLine(boardNaming(movie, movie.sha), movie.store), temp, 'a session naming the movie by its hash');
    expect(run.answer['ok'], `the session plays the movie; got ${tilde(JSON.stringify(run.answer)).slice(0, 600)}`).toBe(true);
    const workers = workersOf(run);
    expect(workers.length, `one decode-worker-live child was started; got ${JSON.stringify(workers.map(showStart))}`).toBe(1);
    expect(workers[0]!.argv[2], 'the worker was started on the store file the hash names').toMatch(new RegExp(`/${movie.sha}$`));
  }, TIMEOUT);
});
