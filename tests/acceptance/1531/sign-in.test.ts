import { afterAll, describe, expect, it } from 'vitest';
import {
  agentLog, askText, asks, byId, card, cleanup, closingOf, copyRecord, events, feedPastHold, handleOf, hook, hubCall, ID, listRows, MINUTE, openAsks, openWorld, pageOf, PLANT,
  quoteAll, Replica, said, SECOND, sessionOf, signIn, signOut, SURFACE, waitFor, type Ev, type Line, type World,
} from './helpers.ts';

afterAll(cleanup, 5 * MINUTE);

let world: Promise<World> | undefined;
const signedInWorld = (): Promise<World> => (world ??= openWorld());

async function lapsedSignIn(plant?: string): Promise<{ failures: string[]; page?: string }> {
  const w = await signedInWorld();
  signIn(w);
  const s = await sessionOf(w);
  const before = new Set(asks(await events(w)).map(handleOf));
  const fresh = (all: Ev[]): Ev[] => openAsks(all).filter((a) => !before.has(handleOf(a)));
  signOut(w);
  await hook(w, s, 'StopFailure', { error: 'authentication_failed' });
  const failures: string[] = [];
  if (!(await waitFor(async () => fresh(await events(w)).length > 0, 2 * MINUTE, 1000))) return { failures: ['the lapsed sign-in raised no row in Needs you within 2 minutes'] };
  const raisedAt = agentLog(w).length;
  await waitFor(() => agentLog(w).slice(raisedAt).filter((l) => /^auth status \d+ out$/.test(l)).length >= 2, 2 * MINUTE, 250);
  const rows = fresh(await events(w));
  const signIns = rows.filter((a) => SURFACE.words.signIn.test(askText(a)));
  if (rows.length !== 1 || signIns.length !== 1) failures.push(`the lapsed sign-in raised ${rows.length} rows, not one sign-in row: ${rows.map((a) => `${handleOf(a)} "${askText(a)}"`).join('; ')}`);
  const task = signIns[0] ?? rows[0]!;
  const handle = handleOf(task);
  const page = pageOf(handle);
  const copy = await copyRecord(w);
  const r = await Replica.launch({ fixture: copy.file, env: w.env, ...(plant ? { plant } : {}) });
  if (!listRows(await r.see()).includes(handle)) failures.push(`Needs you has no row ${handle} for the lapsed sign-in`);
  await r.open(page);
  const seen = await r.see();
  const shown = card(seen).length ? card(seen) : seen.nodes;
  if (!byId(seen, SURFACE.signIn.control)) failures.push(`${page}: the page shows the sign-in line with no ${SURFACE.signIn.control} button: it reads ${quoteAll(shown)}`);
  else {
    const sentBefore = seen.hub.length;
    const logged = agentLog(w).length;
    await r.press(SURFACE.signIn.control);
    const sent = (await r.see()).hub.slice(sentBefore).find((c) => c.method === SURFACE.signIn.method);
    if (!sent) failures.push(`${page}: the press on ${SURFACE.signIn.control} sent no ${SURFACE.signIn.method}`);
    else {
      const reply = await hubCall(w, SURFACE.signIn.method, sent.params as Line, 'app');
      if (reply.error) failures.push(`${page}: the hub refused the app's ${SURFACE.signIn.method}: ${said(reply.error)}`);
      if (!(await waitFor(() => agentLog(w).slice(logged).some((l) => l.startsWith('auth login')), 30 * SECOND, 250))) failures.push(`${page}: its button didn't start the agent's own sign-in`);
    }
  }
  const mark = agentLog(w).length;
  signIn(w);
  const probeAt = await waitFor(() => { const read = agentLog(w).slice(mark).find((l) => /^auth status \d+ in$/.test(l)); return read ? Number(read.split(' ')[2]) : undefined; }, MINUTE, 100);
  const closedAt = await waitFor(async () => (closingOf(await events(w), handle) ? Date.now() : undefined), MINUTE, 250);
  if (!probeAt) failures.push(`${handle}: the probe never read signed in within a minute of signing in`);
  if (!closedAt) failures.push(`${handle}: the row didn't close within a minute of signing in`);
  else if (probeAt && closedAt - probeAt > 10 * SECOND) failures.push(`${handle}: the row closed ${((closedAt - probeAt) / 1000).toFixed(1)} s after the probe read signed in, past 10 s`);
  await feedPastHold(w, r, copy.last, closedAt ? [handle] : [], false);
  if (closedAt && listRows(await r.see()).includes(handle)) failures.push(`${handle}: Needs you still holds the row after it closed`);
  await r.stop();
  return { failures, page };
}

let clean: Promise<{ failures: string[]; page?: string }> | undefined;

describe(`#1531 AC10 ${ID.signIn}`, () => {
  it(`${ID.signIn} a planted lapsed sign-in raises one row with its button, and the row closes within 10 s of the probe reading signed in`, async () => {
    const { failures } = await (clean ??= lapsedSignIn());
    expect(failures, failures.join('\n')).toEqual([]);
  }, 60 * MINUTE);

  it(`${ID.signIn} a planted page that shows the line with no button (${PLANT.signInLineNoButton}) fails, naming the page`, async () => {
    const before = await (clean ??= lapsedSignIn());
    expect(before.failures, `the clean run already fails, so the plant can't be told from it: ${before.failures.join('\n')}`).toEqual([]);
    const planted = await lapsedSignIn(PLANT.signInLineNoButton);
    const caught = planted.failures.filter((f) => planted.page !== undefined && f.startsWith(`${planted.page}:`));
    expect(caught, `the page that shows the line with no button wasn't caught, naming ${planted.page}`).not.toEqual([]);
  }, 60 * MINUTE);
});
