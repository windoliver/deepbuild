import { describe, expect, it } from 'vitest';
import { StopReply } from '../src/stop-reply.js';

const SESSION = 'S';
const OLDER = '01MAXQD5FE2N60RHGQWBYZ3H77';
const NEWER = '01MAXQD7Z0NNQASYPKJJ6XMW7Q';
const BETWEEN = '01MAXQD6Z0NNQASYPKJJ6XMW7Q';

function replyWith(newest: string) {
  const ended: (string | null)[] = [];
  const live = { background: new Map(), judged: true, turn: 1 };
  const reply = new StopReply({
    settings: {},
    services: { now: () => Date.now(), gate: { turnEnded: async (claim: string | null) => { ended.push(claim); } } },
    schedule: { queue: <T>(f: () => Promise<T>) => f() },
    judging: () => ({ judging: async () => ({ claim: 'claim:newer' }), lastMessage: new Map() }),
    state: () => ({ live: new Map([[SESSION, live]]) }),
  } as unknown as ConstructorParameters<typeof StopReply>[0]);
  const meta = (id: string) => ({ id, session: SESSION, agent: 'claude-code', event: 'Stop' }) as unknown as Parameters<StopReply['unheld']>[0];
  reply.claimedAt?.(meta(newest));
  const unheld = (id: string) => reply.unheld(meta(id), () => 0);
  return { ended, unheld, claimAt: (id: string) => reply.claimedAt?.(meta(id)) };
}

describe("an unheld stop's turn end (#29)", () => {
  it('ends no turn once a newer stop of the session has come, whose own reply judges the claim it makes', async () => {
    const { ended, unheld } = replyWith(NEWER);
    await unheld(OLDER);
    expect(ended, "the older stop's late judging would end the newer stop's claim's turn").toEqual([]);
  });

  it("ends no turn when a newer stop's hook, queued ahead of its judging, claims first", async () => {
    const ended: (string | null)[] = [];
    let chain: Promise<unknown> = Promise.resolve();
    const queue = <T>(f: () => Promise<T>): Promise<T> => {
      const run = chain.then(f);
      chain = run.catch(() => undefined);
      return run;
    };
    const reply = new StopReply({
      settings: {},
      services: { now: () => Date.now(), gate: { turnEnded: async (claim: string | null) => { ended.push(claim); } } },
      schedule: { queue },
      judging: () => ({ judging: async () => ({ claim: 'claim:newer' }), lastMessage: new Map() }),
      state: () => ({ live: new Map([[SESSION, { background: new Map(), judged: true, turn: 1 }]]) }),
    } as unknown as ConstructorParameters<typeof StopReply>[0]);
    const meta = (id: string) => ({ id, session: SESSION, agent: 'claude-code', event: 'Stop' }) as unknown as Parameters<StopReply['unheld']>[0];
    let hook!: () => void;
    const hookRunning = new Promise<void>((running) => {
      void queue(() => new Promise<void>((done) => {
        hook = () => {
          reply.claimedAt?.(meta(NEWER));
          done();
        };
        running();
      }));
    });
    const newerHook = chain;
    const older = reply.unheld(meta(OLDER), () => 0);
    await hookRunning;
    hook();
    await newerHook;
    await older;
    expect(ended, "the older stop's judging, queued behind the newer hook, would read the newer stop's claim").toEqual([]);
  });

  it('keeps the newest claiming stop when an older one claims again, as a replay does', async () => {
    const { ended, unheld, claimAt } = replyWith(NEWER);
    claimAt(OLDER);
    await unheld(BETWEEN);
    expect(ended, "a stop older than the newest claiming one still leaves the judging to that one's reply").toEqual([]);
  });

  it('ends the turn on its claim when it is the latest stop of the session', async () => {
    const { ended, unheld } = replyWith(NEWER);
    await unheld(NEWER);
    expect(ended).toEqual(['claim:newer']);
  });
});
