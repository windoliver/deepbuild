import { existsSync, readFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import {
  answers, askText, blocked, byId, canaries, card, cleanup, closingOf, copyRecord, disableAllHooks, doctor, events, failing, feedPastHold, feedSince, fixesOf, handleOf, hubItems, ID, itemNamed,
  launched, listRows, loginService, MINUTE, nodePathFailures, openAsks, openTaskFor, openWorld, own, pageOf, PLANT, plantSecrets, pressedInApp, pressFixInApp, quoteAll,
  Replica, said, SECOND, secretsIn, settled, shows, stopHub, SURFACE, takeOutOurHooks, upgradeNode, waitFor, type Ev, type World,
} from './helpers.ts';

afterAll(cleanup, 5 * MINUTE);

async function newRow(w: World, before: Set<string>, what: string): Promise<{ task: Ev | undefined; failures: string[] }> {
  const fresh = (all: Ev[]): Ev[] => openAsks(all).filter((a) => !before.has(handleOf(a)));
  const seen = await waitFor(async () => { const got = fresh(await events(w)); return got.length ? got : undefined; }, 4 * MINUTE, 1000);
  if (!seen) return { task: undefined, failures: [`${what}: no row came to Needs you within 4 minutes`] };
  await settled(async () => [fresh(await events(w)).map(handleOf), (await hubItems(w))?.map((i) => `${i.agent} ${i.item} ${i.code} ${i.level}`)], MINUTE);
  const rows = fresh(await events(w));
  const failures = rows.length === 1 ? [] : [`${what}: ${rows.length} new rows in Needs you, not one: ${rows.map((a) => `${handleOf(a)} "${askText(a)}"`).join('; ')}`];
  return { task: rows[0], failures };
}

async function clearsByItsButton(w: World, what: string, task: Ev, cleared: () => string[], baseline: Set<string>): Promise<string[]> {
  const handle = handleOf(task);
  const pressed = await pressFixInApp(w, task);
  const failures = pressed.failures.map((f) => `${what}: ${f}`);
  if (pressed.reply?.error) failures.push(`${what}: the hub refused the app's ${SURFACE.fix.method} for ${handle}: ${said(pressed.reply.error)}`);
  if (pressed.sent) {
    if (!(await waitFor(async () => closingOf(await events(w), handle), 3 * MINUTE, 1000))) failures.push(`${what}: ${handle} didn't close by itself within 3 minutes of the press`);
    const fixes = fixesOf(await events(w), handle);
    if (!fixes.some((f) => f.data?.result === SURFACE.fix.cleared)) failures.push(`${what}: no ${SURFACE.fix.event} records the fix of ${handle} as ${SURFACE.fix.cleared}: ${said(fixes.map((f) => f.data))}`);
    await feedPastHold(w, pressed.r, pressed.last, [handle], false);
    if (listRows(await pressed.r.see()).includes(handle)) failures.push(`${what}: Needs you still holds ${handle} after its fix`);
  }
  const trace = await pressed.r.close();
  if (!pressedInApp(trace, SURFACE.fix.control)) failures.push(`${what}: the harness's input log holds no press on ${SURFACE.fix.control}`);
  failures.push(...cleared().map((f) => `${what}: ${f}`));
  const left = failing(await doctor(w)).filter((f) => !baseline.has(f));
  if (left.length) failures.push(`${what}: deep doctor still reads ${left.join(', ')} failing after the fix`);
  return failures;
}

async function hubComesBackByItsButton(w: World): Promise<string[]> {
  const what = 'a stopped hub';
  const copy = await copyRecord(w);
  await stopHub(w);
  loginService(w, { loaded: true, allowed: true });
  const r = await Replica.launch({ fixture: copy.file, env: w.env, hub: 'stopped' });
  await r.advance(5 * SECOND);
  const down = await r.see();
  const failures: string[] = [];
  if (!shows(down.nodes, SURFACE.words.hubDown)) failures.push(`${what}: the window doesn't say the hub isn't answering: it reads ${quoteAll(down.nodes)}`);
  if (!byId(down, SURFACE.hubDown.control)) failures.push(`${what}: the hub-not-answering page has no ${SURFACE.hubDown.control} button: it reads ${quoteAll(down.nodes)}`);
  else {
    const before = launched(w).length;
    await r.press(SURFACE.hubDown.control);
    const pressedAt = Date.now();
    if (!(await waitFor(() => launched(w).length > before, 30 * SECOND, 250))) failures.push(`${what}: the press on ${SURFACE.hubDown.control} didn't restart the login service: the launcher started nothing`);
    for (const pid of launched(w)) own(pid);
    if (!(await waitFor(() => answers(w.socket), 10 * SECOND, 250))) failures.push(`${what}: no hub answered within ${((Date.now() - pressedAt) / 1000).toFixed(1)} s of the press`);
  }
  const trace = await r.close();
  if (!pressedInApp(trace, SURFACE.hubDown.control)) failures.push(`${what}: the harness's input log holds no press on ${SURFACE.hubDown.control}`);
  return failures;
}

async function threeBreaks(): Promise<string[]> {
  const w = await openWorld({ brew: true });
  const baseline = new Set(failing(await doctor(w)));
  const failures: string[] = [];
  const breaks: { what: string; make: () => void; cleared: () => string[] }[] = [
    { what: 'a broken agent settings file', make: () => takeOutOurHooks(w), cleared: () => [] },
    { what: 'a Node path removed by an upgrade', make: () => { upgradeNode(w); }, cleared: () => nodePathFailures(w) },
  ];
  for (const b of breaks) {
    const before = new Set(openAsks(await events(w)).map(handleOf));
    b.make();
    const row = await newRow(w, before, b.what);
    failures.push(...row.failures);
    if (row.task) failures.push(...await clearsByItsButton(w, b.what, row.task, b.cleared, baseline));
  }
  failures.push(...await hubComesBackByItsButton(w));
  return failures;
}

async function fixThatLeavesItFailing(plant: string): Promise<string[]> {
  const w = await openWorld({ plant });
  const item = 'claude.hooks';
  takeOutOurHooks(w);
  const task = await openTaskFor(w, item) ?? blocked(`${item}: no task came to Needs you for DeepBuild's hook entries taken out of ~/.claude/settings.json`);
  const handle = handleOf(task);
  const pressed = await pressFixInApp(w, task);
  const failures = [...pressed.failures];
  if (!pressed.sent) { await pressed.r.stop(); return failures; }
  if (pressed.reply?.error) failures.push(`${item}: the hub refused the app's ${SURFACE.fix.method} for ${handle}: ${said(pressed.reply.error)}`);
  await waitFor(async () => fixesOf(await events(w), handle).length > 0 || closingOf(await events(w), handle), 2 * MINUTE, 1000);
  await settled(async () => { const all = await events(w); return [fixesOf(all, handle).map((f) => f.data?.result), closingOf(all, handle)?.id]; }, MINUTE);
  const still = itemNamed(await doctor(w), item);
  if (still?.level !== 'fail') blocked(`the planted fix (${plant}) cleared ${item} after all: deep doctor reads ${said(still)}`);
  const all = await events(w);
  const closed = closingOf(all, handle);
  if (closed) failures.push(`${item}: its task ${handle} closed (${closed.kind}) though deep doctor still reads it ${still!.code}`);
  const fixes = fixesOf(all, handle);
  if (!fixes.length) failures.push(`${item}: no ${SURFACE.fix.event} records the fix of ${handle}`);
  if (fixes.some((f) => f.data?.result === SURFACE.fix.cleared)) failures.push(`${item}: the fix was recorded ${SURFACE.fix.cleared} though deep doctor still reads it ${still!.code}`);
  await feedSince(w, pressed.r, pressed.last);
  await pressed.r.open(pageOf(handle));
  const seen = await pressed.r.see();
  const shown = card(seen).length ? card(seen) : seen.nodes;
  if (!shows(shown, SURFACE.words.didntWork)) failures.push(`${item}: the card of ${handle} doesn't say the fix didn't work: it reads ${quoteAll(shown)}`);
  await pressed.r.stop();
  return failures;
}

async function noRecipeBundle(): Promise<string[]> {
  const w = await openWorld();
  const item = 'claude.hooks_enabled';
  const secret = canaries();
  plantSecrets(w, secret);
  disableAllHooks(w);
  const task = await openTaskFor(w, item);
  if (!task) return [`${item}: no task came to Needs you for disableAllHooks in ~/.claude/settings.json`];
  const failures: string[] = [];
  const bundle = task.data?.[SURFACE.bundle.field];
  if (typeof bundle !== 'string' || !existsSync(bundle)) failures.push(`${item}: its task names no debug bundle file in data.${SURFACE.bundle.field}: ${said(task.data)}`);
  else {
    if (!bundle.startsWith(join(w.root, SURFACE.bundle.folder))) failures.push(`${item}: its bundle ${bundle} isn't in ~/.deepbuild/${SURFACE.bundle.folder}`);
    const hits = secretsIn(bundle, { 'the control token': readFileSync(join(w.root, 'control.token'), 'utf8').trim(), 'the API key in ~/.claude/settings.json': secret.apiKey, 'the bearer token in a log': secret.bearer });
    if (hits.length) failures.push(`${item}: a scan of ${basename(bundle)} finds ${hits.join(', ')}`);
  }
  const copy = await copyRecord(w);
  const r = await Replica.launch({ fixture: copy.file, env: w.env });
  await r.open(pageOf(handleOf(task)));
  const seen = await r.see();
  const shown = card(seen).length ? card(seen) : seen.nodes;
  if (typeof bundle === 'string' && !shows(shown, basename(bundle))) failures.push(`${item}: the card of ${handleOf(task)} doesn't show the bundle ${basename(bundle)}: it reads ${quoteAll(shown)}`);
  await r.stop();
  return failures;
}

let leftFailing: Promise<string[]> | undefined;

describe(`#1531 AC1 ${ID.clearsByButton}`, () => {
  it(`${ID.clearsByButton} after setup, a broken agent settings file and a Node path removed by an upgrade each show one row, a stopped hub the hub-not-answering page, and each clears by its button in the app`, async () => {
    const failures = await threeBreaks();
    expect(failures, failures.join('\n')).toEqual([]);
  }, 90 * MINUTE);
});

describe(`#1531 AC2 ${ID.exitCode}`, () => {
  it(`${ID.exitCode} a planted fix that exits 0 and leaves the item failing (${PLANT.fixLeavesItemFailing}) shows the fix didn't work`, async () => {
    const failures = await (leftFailing ??= fixThatLeavesItFailing(PLANT.fixLeavesItemFailing));
    expect(failures, failures.join('\n')).toEqual([]);
  }, 60 * MINUTE);

  it(`${ID.exitCode} a planted hub that reads the fix's exit code as its result (${PLANT.fixExitCodeTrusted}) fails, naming the item`, async () => {
    const clean = await (leftFailing ??= fixThatLeavesItFailing(PLANT.fixLeavesItemFailing));
    expect(clean, `the clean run already fails, so the plant can't be told from it: ${clean.join('\n')}`).toEqual([]);
    const caught = (await fixThatLeavesItFailing(PLANT.fixExitCodeTrusted)).filter((f) => f.includes('claude.hooks'));
    expect(caught, 'the hub that reads the exit code as the result wasn\'t caught, naming claude.hooks').not.toEqual([]);
  }, 60 * MINUTE);
});

describe(`#1531 AC5 ${ID.bundle}`, () => {
  it(`${ID.bundle} an item with no recipe shows the debug bundle on its card, and a scan of the bundle finds no secret`, async () => {
    const failures = await noRecipeBundle();
    expect(failures, failures.join('\n')).toEqual([]);
  }, 60 * MINUTE);
});
