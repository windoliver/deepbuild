import { describe, expect, it } from 'vitest';
import { inWorld, MINUTE, SECOND, STOPS, T0, type Cause } from '../85/helpers.ts';
import { replayedContextLimitStop, sessionRecordingOrBlocked } from './helpers.ts';

describe('AC2: replayed, the session\'s stop reads context overflow, gets its one automatic continue, and an attempt that ended there records context full', () => {
  it('AC2: the recorded stop, replayed through the Claude Code facts, reads context_overflow; facts that read it unknown fail here, naming the value', () => {
    const stop = replayedContextLimitStop('AC2');
    expect(
      { cause: stop.cause, verified: stop.verified },
      `${stop.ref}/events.jsonl:${stop.line}: the ${stop.hook} of the turn that ended on its context limit, whose hook error and transcript error entries carry ${stop.values.map((v) => `\`${v}\``).join(', ') || 'no value'}, reads ${String(stop.cause)}`,
    ).toEqual({ cause: 'context_overflow', verified: true });
  });

  it('AC2: the replayed stop gets its one automatic continue, and the re-sent turn ending there again gets no second one', async () => {
    const stop = replayedContextLimitStop('AC2');
    const asReplayed = { ...STOPS.overflow(), cause: stop.cause as Cause, outcome: stop.outcome as 'finished' | 'failed' };
    await inWorld(undefined, async (w) => {
      await w.start('S1', 'T1');
      const first = await w.stop('S1', asReplayed);
      await w.at(T0 + 5 * SECOND);
      expect((await w.continued('S1')).map((c) => [c.because, c.stop]), `${stop.ref}: the stop replayed as ${String(stop.cause)} (values ${stop.values.join(', ') || 'none'}) gets one automatic continue, for a context overflow`).toEqual([['context_overflow', first]]);
      const second = await w.stop('S1', { ...asReplayed, at: T0 + MINUTE });
      await w.at(T0 + MINUTE + 5 * SECOND);
      expect((await w.continued('S1')).map((c) => c.stop), `the re-sent turn ended on its context limit again (stop ${second}): no second continue`).toEqual([first]);
    });
  }, 30_000);

  it('AC2: an attempt whose session ended on the replayed stop records context full', () => {
    sessionRecordingOrBlocked('AC2');
    throw Error('BLOCKED: AC2: an attempt is a session `deep work` started (#91), and at the base no surface plays a recorded session as a started attempt, no suite of #91 exists and no program records an attempt as context full; this clause needs the recording and a blind redraft once #91 names its surface. This is not a pass');
  });
});
