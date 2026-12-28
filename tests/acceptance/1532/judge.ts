import { expect } from 'vitest';
import { Session, type Windows } from './agent.ts';
import { clockMovedTo, clockTime, HOUR, HUB_ANSWERS, hubClock, MINUTE, openUnblockAsks, recorded, RESUMES_WITHIN, SECOND, shown, until, type Ev, type World } from './world.ts';

export const HUB_ACTS = 15 * SECOND;
export interface Stopped { session: Session; stop: string }
export interface Continue { because: string; task: string | null; stop: string; at: number }

export const wholeSecond = (at: number): number => Math.floor(at / SECOND) * SECOND;
export const nonEmpty = <T>(list: T[]): T[] | undefined => (list.length ? list : undefined);

export async function workingSession(w: World, folder: string): Promise<Session> {
  const session = new Session(w, folder);
  await session.starts();
  await session.typed('Fix the cart total.');
  return session;
}

export async function stoppedOn(w: World, folder: string, error: 'rate_limit' | 'overloaded', windows?: Windows): Promise<Stopped> {
  const session = await workingSession(w, folder);
  if (windows) await session.statusLineReports(windows);
  return { session, stop: await session.stopsOn(error) };
}

export async function continuesOf(w: World, session: string): Promise<Continue[]> {
  return (await recorded(w, ['session.continued'], session)).map((e) => ({ because: String(e.data.because), task: typeof e.data.task === 'string' ? e.data.task : null, stop: String(e.data.stop), at: e.ts }));
}

export async function recordedStop(w: World, stopped: Stopped): Promise<Ev> {
  const stop = (await recorded(w, ['agent.stop'], stopped.session.id)).find((e) => e.id === stopped.stop);
  if (!stop) throw Error(`BLOCKED: the record holds no agent.stop ${stopped.stop} of session ${stopped.session.id}`);
  if (!stop.verified) throw Error(`BLOCKED: the hub recorded session ${stopped.session.id}'s stop as unverified, so the stand-in is no session the hub verified`);
  return stop;
}

export async function hubReadEveryStop(w: World): Promise<void> {
  const witness = await stoppedOn(w, `witness-${++w.witnesses}`, 'overloaded');
  const continued = await until(async () => nonEmpty(await continuesOf(w, witness.session.id)), HUB_ANSWERS);
  if (!continued) throw Error(`BLOCKED: a witness session's overloaded stop got no automatic continue within 30 s, so nothing shows the hub read the stops recorded before it (hub clock ${clockTime(hubClock(w))})`);
  await inboxAnsweredAfterTheWitnessContinued(w);
}
const inboxAnsweredAfterTheWitnessContinued = openUnblockAsks;

export async function oneTaskOpens(w: World, what: string): Promise<string> {
  await hubReadEveryStop(w);
  const open = await openUnblockAsks(w);
  expect(open, `${what}: one task opens${open.length ? '' : ', but there is no open task in your inbox'}`).toHaveLength(1);
  return open[0]!;
}

export async function stopReadsSpent(w: World, stopped: Stopped, resets: number, window: string): Promise<void> {
  const { data } = await recordedStop(w, stopped);
  expect({ cause: data.cause, plan_resets: data.plan_resets ?? null }, `session ${stopped.session.id}'s stop is plan_window_spent with plan_resets at the reset of ${window}, ${clockTime(resets)}`).toEqual({ cause: 'plan_window_spent', plan_resets: resets });
}

export async function noneContinued(w: World, stopped: Stopped[], when: string): Promise<void> {
  for (const { session } of stopped) {
    expect(await continuesOf(w, session.id), `session ${session.id} was continued ${when}`).toEqual([]);
  }
}

export async function resumedWithin60s(w: World, stopped: Stopped[], task: string, from: number, event: string): Promise<void> {
  const resumed = async (s: Stopped): Promise<boolean> => (await continuesOf(w, s.session.id)).some((c) => c.stop === s.stop && c.because === 'task_closed');
  await until(async () => (await Promise.all(stopped.map(resumed))).every(Boolean), RESUMES_WITHIN);
  for (const { session, stop } of stopped) {
    const fromItsStop = (await continuesOf(w, session.id)).filter((c) => c.stop === stop);
    expect(fromItsStop.map(({ because, task: closed }) => ({ because, task: closed })), `session ${session.id} resumes once from its stop ${stop}, because task ${task} closed at ${event}, ${clockTime(from)}`).toEqual([{ because: 'task_closed', task }]);
    const after = fromItsStop[0]!.at - from;
    expect(after >= 0 && after <= RESUMES_WITHIN, `session ${session.id} resumes within 60 s of ${event}, ${clockTime(from)}: it resumed at ${clockTime(fromItsStop[0]!.at)}`).toBe(true);
  }
}

export async function sessionsWaitForTheReset(w: World, folders: string[], used: number): Promise<void> {
  const resets = wholeSecond(hubClock(w) + 2 * HOUR);
  const stopped: Stopped[] = [];
  for (const folder of folders) stopped.push(await stoppedOn(w, folder, 'rate_limit', { five_hour: { used, resets } }));
  const sessions = folders.length === 1 ? 'a Claude Code session' : `${folders.length} Claude Code sessions on one account`;
  const task = await oneTaskOpens(w, `${sessions} stopped with error rate_limit while the account's 5-hour reading is ${used}% used and resets in 2 h`);
  for (const s of stopped) await stopReadsSpent(w, s, resets, 'the 5-hour window');
  await clockMovedTo(w, resets - MINUTE);
  await hubReadEveryStop(w);
  await noneContinued(w, stopped, `before the reset, ${clockTime(resets)}`);
  expect(await openUnblockAsks(w), `task ${task} stays open until the reset, ${clockTime(resets)}`).toEqual([task]);
  await clockMovedTo(w, resets);
  await resumedWithin60s(w, stopped, task, resets, 'the reset');
  expect(await openUnblockAsks(w), `task ${task} closes at the reset`).toEqual([]);
}

export async function failureOf(judgment: () => Promise<void>): Promise<string> {
  try { await judgment(); } catch (error) { return error instanceof Error ? error.message : String(error); }
  return '';
}

const NAMES_A_PLAN_WINDOW = /window|\b5 ?h\b|5-hour|five[-_ ]?hour|weekly|\b7 ?d\b|seven[-_ ]?day/i;
export const sayingWindowUnknown = (lines: string[]): string[] => lines.filter((line) => /unknown/i.test(line) && NAMES_A_PLAN_WINDOW.test(line));
export const sayingSpent = (lines: string[]): string[] => lines.filter((line) => /plan_window_spent/.test(line) || (/\bspent\b/i.test(line) && !/unknown/i.test(line)));
const aboutTheStop = (lines: string[]): string[] => lines.filter((line) => /limit|window|unknown|spent|cause|\.why|flag/i.test(line));

export const pageShown = (lines: string[]): string => shown(aboutTheStop(lines));
