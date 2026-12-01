import { afterAll, describe, expect, it } from 'vitest';
import {
  apiBaseUrl, askText, asks, cleanup, events, handleOf, hook, hubCall, ID, lastPos, listener, MINUTE, openWorld, PLANT, said, SECOND, sessionHandle, sessionOf, sleep,
  stepClock, SURFACE, type Ev, type Line, type Session,
} from './helpers.ts';

afterAll(cleanup, 5 * MINUTE);

const STEPS = 20;
const STEP_MS = 30 * SECOND;

const ofSession = (e: Ev, s: Session): boolean => e.session === s.id || e.subject === `session:${sessionHandle(s)}`;
const attempts = (all: Ev[], s: Session): number => all.filter((e) => e.kind === SURFACE.attempt && ofSession(e, s)).length;
const rowText = (row: Line): string => [row.title, row.word, row.why, row.waits_on, (row.doing as Line | undefined)?.text, row.progress].filter((t) => typeof t === 'string').join(' · ');

async function offlineTenMinutes(plant?: string): Promise<string[]> {
  const w = await openWorld(plant ? { plant } : {});
  const net = await listener();
  apiBaseUrl(w, `http://127.0.0.1:${net.port}`);
  const s = await sessionOf(w);
  await hook(w, s, 'PreToolUse');
  await hook(w, s, 'PostToolUse');
  await sleep(3 * SECOND);
  await net.close();
  const before = await events(w);
  const atStop = attempts(before, s);
  await hook(w, s, 'StopFailure', { error: 'server_error' });
  await sleep(8 * SECOND);
  for (let i = 0; i < STEPS; i++) {
    await stepClock(w, STEP_MS);
    await sleep(1500);
  }
  const all = await events(w);
  const failures: string[] = [];
  const rows = ((await hubCall(w, 'rows.read', {})).result?.rows ?? []) as Line[];
  const row = rows.find((r) => r.session === s.id || String(r.id ?? '').includes(sessionHandle(s)) || String(r.address ?? '').includes(sessionHandle(s)));
  if (!row) failures.push(`the session ${s.id} has no row while the Mac is offline: the rows are ${said(rows.map((r) => r.id))}`);
  else if (!SURFACE.words.offline.test(rowText(row))) failures.push(`the session's row doesn't read that the Mac is offline: it reads "${rowText(row)}"`);
  const raised = asks(all).filter((a) => a.log_pos > lastPos(before));
  if (raised.length) failures.push(`an ask was raised while the Mac was offline: ${raised.map((a) => `${handleOf(a)} "${askText(a)}"`).join('; ')}`);
  const atReturn = attempts(all, s);
  if (atReturn !== atStop) failures.push(`the session's attempt count went from ${atStop} to ${atReturn} while the Mac was offline for ${(STEPS * STEP_MS) / MINUTE} minutes`);
  await net.open();
  await sleep(10 * SECOND);
  await net.close();
  return failures;
}

let clean: Promise<string[]> | undefined;

describe(`#1531 AC12 ${ID.offline}`, () => {
  it(`${ID.offline} with the network off for 10 minutes mid-run, the session's row reads offline, no ask is raised, and its attempt count is unchanged when the network returns`, async () => {
    const failures = await (clean ??= offlineTenMinutes());
    expect(failures, failures.join('\n')).toEqual([]);
  }, 60 * MINUTE);

  it(`${ID.offline} a planted flow that spends attempts while offline (${PLANT.offlineSpendsAttempts}) fails, naming the count`, async () => {
    const before = await (clean ??= offlineTenMinutes());
    expect(before, `the clean run already fails, so the plant can't be told from it: ${before.join('\n')}`).toEqual([]);
    const caught = (await offlineTenMinutes(PLANT.offlineSpendsAttempts)).filter((f) => f.includes('attempt count went from'));
    expect(caught, 'the flow that spends attempts while offline wasn\'t caught, naming the count').not.toEqual([]);
  }, 60 * MINUTE);
});
