import { describe, expect, it } from 'vitest';
import { stopBehindItsHook } from '../src/stop-behind-hook.js';
import { ulid, type HookMeta } from '../src/wire.js';

const stopAt = 1_800_000_000_000;
const stop = { id: ulid(stopAt), session: 'S', event: 'Stop', agent: 'claude-code' } as HookMeta;
const deferred = () => {
  let done!: () => void;
  const hooked = new Promise<void>((resolve) => { done = resolve; });
  return { hooked, done };
};
const watched = () => {
  const held: unknown[] = [];
  const judged: string[] = [];
  return { held, judged, o: { judgeLater: async () => { judged.push('judged'); }, held: async (r: unknown) => { held.push(r); }, now: () => stopAt + 4000, stepped: 0 } };
};

describe("a held stop's reply and its own hook (#29)", () => {
  it('builds the reply once the stop\'s hook is in, before the reply\'s deadline, and records no hold of its own', async () => {
    const { hooked, done } = deferred();
    const w = watched();
    done();
    const until = Date.now() + 60_000;
    const reply = await stopBehindItsHook(stop, hooked, until, w.o);
    expect([reply, w.held, w.judged], "the hook came in time, so the reply is built as ever").toEqual([undefined, [], []]);
  });

  it("past the reply's deadline tells the agent the stop isn't judged yet, records the hold with no claim, and judges the turn only once the hook is in", async () => {
    const { hooked, done } = deferred();
    const w = watched();
    const until = Date.now() - 1;
    const reply = await stopBehindItsHook(stop, hooked, until, w.o);
    const before = [...w.judged];
    done();
    await hooked;
    await Promise.resolve();
    expect([reply?.message.startsWith("DeepBuild hasn't judged this stop yet"), w.held, before, w.judged], "the agent is told, the hold is in the record, and the turn is judged once its hook is in, not before").toEqual([
      true,
      [{ session: 'S', stop: stop.id, claim: null, stopAt, readyAt: stopAt + 4000, replyAt: stopAt + 4000, questionMs: 0, codeChanging: false, budgetCost: [] }],
      [],
      ['judged'],
    ]);
  });

  it("waits for another hook's own intake however long it takes, as before", async () => {
    const { hooked, done } = deferred();
    const w = watched();
    const until = Date.now() - 1;
    const reply = stopBehindItsHook({ ...stop, event: 'UserPromptSubmit' }, hooked, until, w.o);
    done();
    expect([await reply, w.held, w.judged], 'only a Stop gives up at its deadline').toEqual([undefined, [], []]);
  });
});
