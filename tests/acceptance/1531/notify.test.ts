import { afterAll, describe, expect, it } from 'vitest';
import {
  bareWorld, blocked, byId, card, cleanup, copyRecord, events, feedPastHold, feedRaw, handleOf, hubCall, ID, itemOf, listRows, MINUTE, newAskLike, ONE_ASK, ONE_ASK_RECORD,
  openAsks, openTaskFor, openWorld, pageOf, PLANT, quoteAll, Replica, rowNodes, rowSetLands, said, SECOND, shows, SURFACE, takeOutOurHooks, ulidOf, waitFor, type Line,
} from './helpers.ts';

afterAll(cleanup, 5 * MINUTE);

const DUE = 'ask:01KB1531AK0000000000000001';

async function notAskedAndDue(plant?: string): Promise<string[]> {
  const { env } = bareWorld();
  const r = await Replica.launch({ fixture: ONE_ASK_RECORD, env, notifications: 'not_asked', ...(plant ? { plant } : {}) });
  const { session, event } = newAskLike(ONE_ASK, ulidOf(DUE));
  await feedRaw(r, session, event);
  await r.advance(5 * SECOND);
  const seen = await r.see();
  const failures: string[] = [];
  const row = rowNodes(seen, DUE);
  if (!row.length) failures.push(`${DUE}: Needs you has no row for the ask that came due: its rows are ${said(listRows(seen))}`);
  else if (!shows(row, SURFACE.words.notNotified)) failures.push(`${DUE}: its row doesn't read "${SURFACE.words.notNotified}" with notifications not asked: it reads ${quoteAll(row)}`);
  const trace = await r.close();
  const notified = trace.notifications.filter((n) => JSON.stringify(n).includes(ulidOf(DUE)));
  if (notified.length) failures.push(`${DUE}: the app's log says notified with notifications not asked: ${said(notified)}`);
  return failures;
}

async function deniedWithOneAskOpen(): Promise<string[]> {
  const w = await openWorld();
  takeOutOurHooks(w);
  const open = await openTaskFor(w, 'claude.hooks') ?? blocked('claude.hooks: no task came to Needs you to stand for the one open ask');
  const openBefore = openAsks(await events(w)).map(handleOf);
  if (openBefore.length !== 1) blocked(`the world holds ${openBefore.length} open asks, not one: ${said(openBefore)}`);
  await rowSetLands(w, handleOf(open), true);
  const copy = await copyRecord(w);
  const r = await Replica.launch({ fixture: copy.file, env: w.env, notifications: 'denied' });
  const failures: string[] = [];
  const first = await r.see();
  const rowsBefore = listRows(first).filter((id) => id.startsWith('ask:'));
  const reports = first.hub.filter((c) => c.method === 'notifications.report');
  if (!reports.length) failures.push(`the app reported no notification setting to the hub: it sent ${said(first.hub.map((c) => c.method))}`);
  for (const c of reports) {
    const reply = await hubCall(w, 'notifications.report', c.params as Line, 'app');
    if (reply.error) failures.push(`the hub refused the app's notifications.report: ${said(reply.error)}`);
  }
  const raised = await waitFor(async () => { const now = openAsks(await events(w)).filter((a) => !openBefore.includes(handleOf(a))); return now.length ? now : undefined; }, 3 * MINUTE, 1000);
  if (!raised) failures.push(`with notifications denied and ${handleOf(open)} open, no row was raised in 3 minutes`);
  await feedPastHold(w, r, copy.last, (raised ?? []).map(handleOf), true);
  const after = await r.see();
  const rowsAfter = listRows(after).filter((id) => id.startsWith('ask:'));
  if (rowsAfter.length !== rowsBefore.length + 1) failures.push(`Needs you holds ${rowsAfter.length} rows with notifications denied and one ask open, not ${rowsBefore.length + 1}: ${said(rowsAfter)}`);
  const added = rowsAfter.filter((id) => !rowsBefore.includes(id));
  for (const handle of added) {
    await r.open(pageOf(handle));
    const page = await r.see();
    const shown = card(page).length ? card(page) : page.nodes;
    if (!byId(page, SURFACE.fix.control)) { failures.push(`${handle}: the notifications row's card has no ${SURFACE.fix.control} button: it reads ${quoteAll(shown)}`); continue; }
    await r.press(SURFACE.fix.control);
    const opened = (await r.see()).opened;
    if (!opened.some((u) => SURFACE.urls.notifications.test(u))) failures.push(`${handle}: its button didn't open DeepBuild's notification settings: the app opened ${said(opened)}`);
  }
  for (const a of (raised ?? [])) if (itemOf(a) !== 'app.notifications') failures.push(`${handleOf(a)}: the row raised for notifications denied isn't app.notifications's task: ${said(a.data)}`);
  await r.stop();
  return failures;
}

async function quietCount(plant?: string): Promise<{ failures: string[]; count: string }> {
  const { env } = bareWorld();
  const r = await Replica.launch({ fixture: ONE_ASK_RECORD, env, notifications: 'denied', ...(plant ? { plant } : {}) });
  await r.advance(3 * SECOND);
  const seen = await r.see();
  await r.stop();
  const count = seen.menuBar.trim();
  const words = count.split(/\s+/).filter(Boolean);
  const failures: string[] = [];
  if (!/\d/.test(count)) failures.push(`the count "${count}" holds no number with notifications denied and one ask open`);
  if (words.length >= 5) failures.push(`the count "${count}" is ${words.length} words, not under five`);
  return { failures, count };
}

let notAsked: Promise<string[]> | undefined;
let quiet: Promise<{ failures: string[]; count: string }> | undefined;

describe(`#1531 AC7 ${ID.notified}`, () => {
  it(`${ID.notified} with notifications not asked an ask that comes due reads "not notified" and is never logged notified; with them denied and one ask open, Needs you holds one more row whose button opens DeepBuild's notification settings`, async () => {
    const failures = [...await (notAsked ??= notAskedAndDue()), ...await deniedWithOneAskOpen()];
    expect(failures, failures.join('\n')).toEqual([]);
  }, 60 * MINUTE);

  it(`${ID.notified} a planted app that reads not asked as allowed (${PLANT.notAskedReadsAllowed}) fails, naming the ask`, async () => {
    const clean = await (notAsked ??= notAskedAndDue());
    expect(clean, `the clean run already fails, so the plant can't be told from it: ${clean.join('\n')}`).toEqual([]);
    const caught = (await notAskedAndDue(PLANT.notAskedReadsAllowed)).filter((f) => f.includes(DUE));
    expect(caught, `the app that reads not asked as allowed wasn't caught, naming ${DUE}`).not.toEqual([]);
  }, 30 * MINUTE);
});

describe(`#1531 AC11 ${ID.quiet}`, () => {
  it(`${ID.quiet} with notifications denied and one ask open, the count's text is a number in under five words`, async () => {
    const { failures } = await (quiet ??= quietCount());
    expect(failures, failures.join('\n')).toEqual([]);
  }, 30 * MINUTE);

  it(`${ID.quiet} a planted count that carries the instruction (${PLANT.countCarriesInstruction}) fails the quiet check, naming the string`, async () => {
    const clean = await (quiet ??= quietCount());
    expect(clean.failures, `the clean run already fails, so the plant can't be told from it: ${clean.failures.join('\n')}`).toEqual([]);
    const planted = await quietCount(PLANT.countCarriesInstruction);
    const caught = planted.failures.filter((f) => planted.count !== '' && f.includes(`"${planted.count}"`));
    expect(caught, `the count that carries the instruction wasn't caught, naming "${planted.count}"`).not.toEqual([]);
  }, 30 * MINUTE);
});
