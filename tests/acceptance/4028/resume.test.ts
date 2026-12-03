import { afterAll, describe, it } from 'vitest';
import { cleanup, resumesAcrossRestart } from './helpers.ts';

afterAll(cleanup, 60_000);

describe('#4028.fe27218e an SSE client resuming at after_seq across 200 new events and a hub restart gets 51..250 exactly once, in order', () => {
  it('#4028.fe27218e a client cut at the 50th event resumes with after_seq after 200 more events and a hub restart and receives events 51..250 in exact order, none dropped or duplicated', async () => {
    await resumesAcrossRestart();
  }, 600_000);
});
