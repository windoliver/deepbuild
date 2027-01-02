import { afterAll, describe, expect, it } from 'vitest';
import { cleanup, shared } from '../669/helpers.ts';
import { GIT_LOG_CITED, linesNaming, paraphrasedStop, VITEST_CITED } from './world.ts';

const stop = shared(paraphrasedStop);
afterAll(cleanup);

describe('#1716.322b7615 the floor still sends back a paraphrased cite and a run never made, in a repo whose checks are approved', () => {
  it('#1716.322b7615 a held stop citing `git log` for the `git log --oneline -1` it ran is sent back naming `git log`', async () => {
    const s = await stop();
    expect(s.reply?.json?.decision, `the stop is held and sent back: ${s.world}`).toBe('block');
    expect(linesNaming(s, GIT_LOG_CITED), `the send-back names the cite ${GIT_LOG_CITED}: ${s.world}`).not.toEqual([]);
  });

  it('#1716.322b7615 a held stop citing `vitest run`, which it never ran itself (only `npm test`), is sent back naming `vitest run`', async () => {
    const s = await stop();
    expect(s.reply?.json?.decision, `the stop is held and sent back: ${s.world}`).toBe('block');
    expect(linesNaming(s, VITEST_CITED), `the send-back names the cite ${VITEST_CITED}: ${s.world}`).not.toEqual([]);
  });
});
