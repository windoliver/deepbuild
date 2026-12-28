import { afterEach, expect, it } from 'vitest';
import { continuesOf, HUB_ACTS, hubReadEveryStop, oneTaskOpens, resumedWithin60s, stopReadsSpent, wholeSecond, workingSession } from './judge.ts';
import { call, cleanup, clockMovedTo, clockTime, HOUR, hubClock, MINUTE, objOf, openUnblockAsks, pageEvents, recorded, RESUMES_WITHIN, shown, until, world } from './world.ts';

afterEach(cleanup, 2 * MINUTE);

const FINDING_OPENS = 'the checkout journey fails';
const FINDING = `${FINDING_OPENS} at step 3: the cart total reads 0`;
const REQUIREMENT = 'req:01K74G0A1B2C3D4E5F6G7H8J9K#R1';
const idOf = (handle: string): string => handle.slice(handle.indexOf(':') + 1);
const carriesTheFail = (text: string, verdict: string, claim: string): boolean =>
  [verdict, claim].some((handle) => text.includes(idOf(handle))) || text.includes(FINDING_OPENS) || (/\bFAIL\b/.test(text) && /\bjourney\b/.test(text));

it("AC6 #1532.b318ffbe a slow-lane FAIL that lands during the wait stays on the session's page and goes with the resume, and no turn starts before the reset", async () => {
  const w = await world();
  const session = await workingSession(w, 'folder-1');
  await session.edits('total.ts', 'export const total = (items: number[]): number => items.reduce((sum, item) => sum + item, 0);\n');
  await session.endsTurnSaying('Fixed the total. Done.');
  const made = await until(async () => (await recorded(w, ['claim.made'], session.id)).at(-1), HUB_ACTS);
  if (!made) throw Error(`BLOCKED: session ${session.id}'s turn of work, ended saying done, made no claim within 15 s, so no slow-lane verdict can land on one`);
  const claim = `claim:${made.id}`;
  const resets = wholeSecond(hubClock(w) + 2 * HOUR);
  await session.statusLineReports({ five_hour: { used: 100, resets } });
  await session.typed('Now run the tests.');
  const stopped = { session, stop: await session.stopsOn('rate_limit') };
  const task = await oneTaskOpens(w, 'a Claude Code session with a claim stopped with error rate_limit while its 5-hour reading is 100% used and resets in 2 h');
  await stopReadsSpent(w, stopped, resets, 'the 5-hour window');
  const waiter = session.startsWaiter();
  const verdict = String((await call(w, 'test.verdict', {
    session: session.id, claim, outcome: 'FAIL', round: 1,
    requirements: [{ req: REQUIREMENT, outcome: 'FAIL', check: 'journey', smallest: FINDING }], ran: [{ check: 'journey', outcome: 'failed' }],
  })).verdict);
  const failWaitsOnThePage = async (when: string): Promise<void> => {
    await hubReadEveryStop(w);
    expect(waiter.wake(), `no turn starts in session ${session.id} ${when}: its waiter was woken with ${shown(waiter.wake())}`).toBeUndefined();
    expect(await continuesOf(w, session.id), `session ${session.id} was continued ${when}`).toEqual([]);
    const onThePage = (await pageEvents(w, session.id)).some((e) => e.kind === 'verdict.made' && objOf(e.data).verdict === verdict && objOf(e.data).outcome === 'FAIL');
    expect(onThePage, `the FAIL ${verdict} stays on session ${session.id}'s page ${when}`).toBe(true);
    expect(await openUnblockAsks(w), `task ${task} stays open ${when}`).toEqual([task]);
  };
  await failWaitsOnThePage('as the slow-lane FAIL lands, during the wait');
  await clockMovedTo(w, resets - MINUTE);
  await failWaitsOnThePage(`a minute before the reset, ${clockTime(resets)}`);
  await clockMovedTo(w, resets);
  await resumedWithin60s(w, [stopped], task, resets, 'the reset');
  const wake = await until(() => waiter.wake(), RESUMES_WITHIN);
  expect(wake !== undefined && wake.at >= resets, `no turn starts in session ${session.id} before the reset, ${clockTime(resets)}: its waiter was woken ${wake ? `at ${clockTime(wake.at)}` : 'by nothing within 60 s of it'}`).toBe(true);
  const resumedWith = wake?.text ?? '';
  expect(carriesTheFail(resumedWith, verdict, claim), `the FAIL ${verdict} on ${claim} ("${FINDING}") goes with the resume: session ${session.id}'s resumed turn starts with ${shown(resumedWith)}`).toBe(true);
}, 5 * MINUTE);
