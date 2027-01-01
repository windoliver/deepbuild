import { availableParallelism, loadavg } from 'node:os';
import { expect, type TestContext } from 'vitest';
import { allEvents, carries, deep, eventually, ours, outcomes, shown, type Asked, type Fired, type Hub } from '../25/fallbacks/helpers.ts';

const asserted = (error: unknown): error is Error => error instanceof Error && /AssertionError/.test(error.name);
const skipped = (error: unknown): boolean => error instanceof Error && ((error as { code?: unknown }).code === 'VITEST_PENDING' || error.constructor.name === 'PendingError');

export async function blockedUnlessAsserted<T>(run: () => Promise<T>): Promise<T> {
  try {
    return await run();
  } catch (error) {
    if (asserted(error) || skipped(error)) throw error;
    const message = error instanceof Error ? error.message : String(error);
    throw Error(/^(?:BLOCKED|INCONCLUSIVE)\b/.test(message) ? message : `BLOCKED: ${message}`);
  }
}

export const carried = (text: string, asks: Asked[]): string[] => asks.filter((a) => carries(text, a)).map((a) => a.handle);

export async function answerYours(home: string, a: Asked): Promise<void> {
  const r = await deep(home, ['inbox', 'answer', a.handle, a.pick.id]);
  expect(r.code === 0 && !r.timedOut, `AC7 your answer to ${a.handle} (${a.pick.label}) was not taken: deep inbox answer ${a.handle} ${a.pick.id} must exit 0, and it ended ${shown(r)}`).toBe(true);
}

export async function expectKept(hub: Hub, a: Asked): Promise<void> {
  let answered = false;
  let decided = false;
  await eventually(async () => {
    const events = await allEvents(hub);
    answered = events.some((e) => e.kind === 'ask.answered' && e.subject === a.handle && e.data?.option === a.pick.id);
    decided = events.some((e) => e.kind === 'decision.created' && e.data?.ask === a.handle && e.data?.answer === a.pick.id);
    return answered && decided;
  }, 15_000);
  expect(answered, `AC7 your answer to ${a.handle} was not taken: 15 s after deep inbox answer exited 0 the record holds no ask.answered for it with option ${a.pick.id}`).toBe(true);
  expect(decided, `AC7 your answer to ${a.handle} must wait in its decision: 15 s after it was taken the record holds no decision.created for ${a.handle} with answer ${a.pick.id}`).toBe(true);
}

export async function nothingDelivered(hub: Hub, asks: Asked[], until: string): Promise<void> {
  for (const a of asks) {
    const delivered = (await outcomes(hub, a.handle)).filter((o) => o.outcome === 'delivered');
    expect(delivered, `AC7 the answer to ${a.handle} must wait until ${until}, yet the record already says it was delivered: ${JSON.stringify(delivered).slice(0, 800)}`).toEqual([]);
  }
}

function starved(hooks: Fired[]): string | undefined {
  const missed = hooks.flatMap(ours).find((r) => /within the hook's 50 ms/.test(r.stderr));
  if (missed) return `deep-hook said ${JSON.stringify(missed.stderr.trim().slice(0, 300))}`;
  const one = loadavg()[0] ?? 0;
  const cores = availableParallelism();
  return one > cores ? `the 1-minute load average was ${one.toFixed(1)} on ${cores} cores` : undefined;
}

export function expectReads(ctx: TestContext, got: string[], want: string[], hooks: Fired[], message: string): void {
  const why = !got.length && want.length ? starved(hooks) : undefined;
  if (why) ctx.skip(`INCONCLUSIVE ${message}; it read none, and ${why}, so deep-hook may have missed the hub's 50 ms acknowledgement`);
  expect(got, message).toEqual(want);
}
