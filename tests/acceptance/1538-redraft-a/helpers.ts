import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readFileSync, unlinkSync } from 'node:fs';
import { tmpdir, userInfo } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll } from 'vitest';
import * as t1531 from '../1531/helpers.ts';
import { App, blocked, run, sha256, sleep, t26, useCleanup } from '../1809/helpers.ts';
import { access, crowdTheBar, forgetDomains, freshApp, itemOf, probe as barProbe, quit, readingOf, seenVerdict, storedPosition, storePosition, type Access, type Crowd, type Item, type Reading, type Rect, type Verdict } from '../1538/helpers.ts';

export { seenVerdict, type Reading, type Verdict };
export const MIN = 60_000;

export const ID = {
  seen: '#1538.05c1ddb0',
  dragged: '#1538.73ffe484',
  kept: '#1538.2d6f6a40',
  unseen: '#1538.f78a29e5',
  narrow: '#1538.2fd2305a',
} as const;

export const PLANT = {
  drawsSentence: 'menu-bar-draws-sentence',
  storesPosition: 'menu-bar-stores-position',
} as const;
export type Plant = (typeof PLANT)[keyof typeof PLANT];

export const POSITION_KEY = 'NSStatusItem Preferred Position Item-0';
export const SENTENCE = '2 asks need you';
export const HUB_DOWN = "The hub isn't answering";
const MARK_PT = 20;
const SUITE = fileURLToPath(new URL('./', import.meta.url));
const BIN = join(tmpdir(), `dd1538a-bin-${userInfo().uid}-${sha256(SUITE).slice(0, 8)}`);

export function useWorlds(): void {
  useCleanup();
  afterAll(() => t1531.cleanup(), 5 * MIN);
}

const at = (f: Rect): string => `x ${f[0]}–${f[0] + f[2]} (${f[2]} pt wide), y ${f[1]}–${f[1] + f[3]}`;
const centre = (f: Rect): number => f[0] + f[2] / 2;
const right = (f: Rect): number => f[0] + f[2];

async function compiled(source: string, stem: string): Promise<string> {
  mkdirSync(BIN, { recursive: true });
  const out = join(BIN, `${stem}-${sha256(readFileSync(source)).slice(0, 12)}`);
  if (!existsSync(out)) {
    const r = await run('swiftc', ['-O', '-module-cache-path', join(BIN, 'swift-cache'), source, '-o', out]);
    if (r.code !== 0) blocked(`${source} didn't compile: ${r.stderr.slice(-400)}`);
  }
  return out;
}

export async function readyToRead(): Promise<Access> {
  const deadline = Date.now() + 10 * MIN;
  let a = await access();
  while (a.locked && Date.now() < deadline) {
    await sleep(15_000);
    a = await access();
  }
  const ready = seenVerdict({ access: a, item: null, parkedBefore: 0, parkedAfter: 0, drawn: null });
  if (ready.verdict === 'BLOCKED') blocked(`${ready.why}${a.locked ? ' (waited 10 minutes for an unlock)' : ''}`);
  return a;
}

export const openAsksIn = async (w: t1531.World): Promise<string[]> => t1531.openAsks(await t1531.events(w)).map(t1531.handleOf);

export async function twoAskWorld(): Promise<t1531.World> {
  const w = await t1531.openWorld();
  t1531.takeOutOurHooks(w);
  if (!(await t1531.openTaskFor(w, 'claude.hooks'))) blocked('with DeepBuild\'s hooks taken out the hub raised no claude.hooks task in 3 minutes');
  const open = await openAsksIn(w);
  if (open.length !== 1) blocked(`before the app starts the hub's record holds ${open.length} open asks, not one: ${JSON.stringify(open)}`);
  return w;
}

export async function recordHoldsTwo(w: t1531.World): Promise<void> {
  const deadline = Date.now() + 4 * MIN;
  let open = await openAsksIn(w);
  while (open.length !== 2 && Date.now() < deadline) {
    await sleep(2000);
    open = await openAsksIn(w);
  }
  if (open.length !== 2) blocked(`4 minutes after the launch the hub's record holds ${open.length} open asks, not two: ${JSON.stringify(open)}`);
}

export const launchApp = (w: t1531.World, bin: string, plant: Plant | null): Promise<App> =>
  App.launch(w.home, bin, { DEEP_APP_NOTIFICATION_SETTING: 'denied', ...(plant ? { DEEP_HUB_PLANT: plant } : {}) });

const parked = async (): Promise<number> => (await barProbe<{ groups: { shown: boolean }[] }>('bar')).groups.filter((g) => !g.shown).length;

interface Prepared { w: t1531.World; name: string; bin: string }
async function prepared(plant: Plant | null, domains: string[]): Promise<Prepared> {
  await readyToRead();
  const w = await twoAskWorld();
  const { name, bin } = await freshApp(plant ? 'env-plants' : 'plain');
  domains.push(name);
  if ((await storedPosition(name)) !== null) blocked(`the fresh name ${name} already holds ${POSITION_KEY}`);
  return { w, name, bin };
}

async function countedReading(w: t1531.World, app: App, parkedBefore: number): Promise<Reading> {
  await recordHoldsTwo(w);
  return readingOf(app, parkedBefore);
}

export async function seenOnCrowdedBar(): Promise<{ reading: Reading; noStatusItem: Reading }> {
  const domains: string[] = [];
  let crowd: Crowd | undefined;
  let app: App | undefined;
  try {
    const { w, bin } = await prepared(null, domains);
    crowd = await crowdTheBar();
    const before = await parked();
    app = await launchApp(w, bin, null);
    const reading = await countedReading(w, app, before);
    const noStatusItem: Reading = { ...reading, item: await itemOf(process.pid), parkedAfter: before };
    return { reading, noStatusItem };
  } finally {
    await app?.stop();
    await crowd?.stop();
    await forgetDomains(domains);
  }
}

export async function draggedFailures(plant: Plant | null): Promise<string[]> {
  const domains: string[] = [];
  let crowd: Crowd | undefined;
  let first: App | undefined;
  let again: App | undefined;
  try {
    const { w, name, bin } = await prepared(plant, domains);
    crowd = await crowdTheBar();
    const before = await parked();
    first = await launchApp(w, bin, plant);
    const reading = await countedReading(w, first, before);
    const seen = seenVerdict(reading);
    if (seen.verdict === 'BLOCKED' || seen.verdict === 'INCONCLUSIVE') throw Error(`${seen.verdict}: before the drag, ${seen.why}`);
    if (seen.verdict === 'FAIL') return [`before the drag: ${seen.why}`];
    const storedAtLaunch = await storedPosition(name);
    const from = reading.item!.frame;
    const anchor = crowd.frames.reduce((best, f) => (right(f) > right(best) ? f : best), crowd.frames[0]!);
    const to = [right(anchor) - 3, anchor[1] + anchor[3] / 2];
    await barProbe('drag', String(centre(from)), String(from[1] + from[3] / 2), String(to[0]), String(to[1]));
    await sleep(3000);
    const dragged = (await itemOf(first.pid))?.frame;
    if (!dragged) throw Error(`INCONCLUSIVE: after the Cmd-drag the item has no frame on the bar; it was at ${at(from)}`);
    if (Math.abs(centre(dragged) - centre(from)) < from[2]) throw Error(`INCONCLUSIVE: the Cmd-drag from ${at(from)} toward x ${to[0]} left the item at ${at(dragged)}, less than one item's width away`);
    await quit(first);
    const storedAfterQuit = await storedPosition(name);
    const beforeAgain = await parked();
    again = await launchApp(w, bin, plant);
    const back = await readingOf(again, beforeAgain);
    const storedNow = await storedPosition(name);
    const went = back.item ? at(back.item.frame) : 'no frame on the bar';
    const failures: string[] = [];
    const reopened = seenVerdict(back);
    if (reopened.verdict !== 'PASS') failures.push(`after quitting and launching again, ${reopened.verdict}: ${reopened.why}`);
    else if (Math.abs(centre(back.item!.frame) - centre(dragged)) > dragged[2]) failures.push(`after quitting and launching again the item went to ${went}, not the dragged place ${at(dragged)}`);
    if (storedAtLaunch !== null) failures.push(`the app stored its own position ${storedAtLaunch} under ${POSITION_KEY} at its first launch, where none was stored; the item went to ${went}, dragged to ${at(dragged)}`);
    else if (storedNow !== storedAfterQuit) failures.push(`the app stored its own position ${storedNow} under ${POSITION_KEY} at its second launch, where the drag and the quit left ${storedAfterQuit}; the item went to ${went}, dragged to ${at(dragged)}`);
    return failures;
  } finally {
    await again?.stop();
    await first?.stop();
    await crowd?.stop();
    await forgetDomains(domains);
  }
}

async function whereAStandInHolding(value: number): Promise<Rect> {
  const name = `standin${randomBytes(4).toString('hex')}`;
  const bin = join(BIN, name);
  try {
    await storePosition(name, value);
    copyFileSync(await compiled(fileURLToPath(new URL('../1538/crowd.swift', import.meta.url)), 'crowd'), bin);
    const child = spawn(bin, ['2'], { stdio: ['ignore', 'pipe', 'ignore'] });
    t26.own(child.pid);
    await new Promise<void>((resolve) => { child.stdout!.once('data', () => resolve()); child.once('exit', () => resolve()); });
    await sleep(2500);
    const there = (await barProbe<Item[]>('item', String(child.pid))).find((i) => i.frame[2] > 0)?.frame;
    child.kill('SIGTERM');
    for (let n = 0; n < 40 && child.exitCode === null && child.signalCode === null; n++) await sleep(50);
    if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL');
    await sleep(1500);
    return there ?? blocked(`a plain status item holding ${POSITION_KEY} = ${value} has no frame on the crowded bar, so there is no place to compare with`);
  } finally {
    await forgetDomains([name]);
    if (existsSync(bin)) unlinkSync(bin);
  }
}

export async function keptFailures(): Promise<string[]> {
  const value = 400;
  const domains: string[] = [];
  let crowd: Crowd | undefined;
  let app: App | undefined;
  try {
    const { w, name, bin } = await prepared(null, domains);
    await storePosition(name, value);
    crowd = await crowdTheBar();
    const there = await whereAStandInHolding(value);
    const before = await parked();
    app = await launchApp(w, bin, null);
    const reading = await countedReading(w, app, before);
    const failures: string[] = [];
    const afterLaunch = await storedPosition(name);
    if (afterLaunch === null || Number(afterLaunch) !== value) failures.push(`after the launch ${POSITION_KEY} reads ${afterLaunch}, not the ${value} it held`);
    const seen = seenVerdict(reading);
    if (seen.verdict === 'BLOCKED' || seen.verdict === 'INCONCLUSIVE') throw Error(`${seen.verdict}: ${seen.why}`);
    if (seen.verdict === 'FAIL') failures.push(seen.why);
    else if (Math.abs(right(reading.item!.frame) - right(there)) > reading.item!.frame[2]) failures.push(`the item opened at ${at(reading.item!.frame)}, not where a status item holding ${value} opens on this bar, ${at(there)}`);
    await quit(app);
    const afterQuit = await storedPosition(name);
    if (afterQuit === null || Number(afterQuit) !== value) failures.push(`after quitting ${POSITION_KEY} reads ${afterQuit}, not the ${value} it held`);
    return failures;
  } finally {
    await app?.stop();
    await crowd?.stop();
    await forgetDomains(domains);
  }
}

export interface Beside { runs: [number, number][]; lines: string[] }
export async function besideTheMark(frame: Rect): Promise<Beside> {
  const path = join(tmpdir(), `dd1538a-shot-${randomBytes(6).toString('hex')}.png`);
  const shot = await run('/usr/sbin/screencapture', ['-x', `-R${frame.join(',')}`, path]);
  if (shot.code !== 0 || !existsSync(path)) blocked(`screencapture of ${at(frame)} failed: ${shot.stderr.slice(-300)}`);
  const perPoint = readFileSync(path).readUInt32BE(16) / frame[2];
  const read = await run(await compiled(join(SUITE, 'probe.swift'), 'probe'), ['beside', path, String(perPoint)], undefined, 60_000);
  unlinkSync(path);
  if (read.code !== 0) blocked(`probe beside failed: ${read.stderr.slice(-300)}`);
  return JSON.parse(read.stdout) as Beside;
}
const besideText = (b: Beside): string => b.lines.join(' ').trim();
const inkPastMark = (b: Beside): [number, number][] => (b.runs.length ? b.runs.filter((r) => r[1] > b.runs[0]![0] + MARK_PT) : []);

interface OnPlainBar { w: t1531.World; app: App; before: number }
async function onPlainBar(plant: Plant | null, domains: string[]): Promise<OnPlainBar> {
  const { w, bin } = await prepared(plant, domains);
  const before = await parked();
  if (before) blocked(`the bar already holds ${before} items in its overflow, where a never-seen item lands whatever it draws`);
  return { w, app: await launchApp(w, bin, plant), before };
}

async function namedTwo(on: OnPlainBar): Promise<{ item: Item | null; drawn: Beside | null }> {
  await recordHoldsTwo(on.w);
  const deadline = Date.now() + 45_000;
  for (;;) {
    const item = await itemOf(on.app.pid);
    const drawn = item ? await besideTheMark(item.frame) : null;
    if ((item?.title === SENTENCE && drawn && besideText(drawn)) || Date.now() > deadline) return { item, drawn };
    await sleep(1000);
  }
}

export async function countBesideMarkFailures(plant: Plant | null): Promise<string[]> {
  const domains: string[] = [];
  let on: OnPlainBar | undefined;
  try {
    on = await onPlainBar(plant, domains);
    const { item, drawn } = await namedTwo(on);
    if (!item || !drawn) throw Error(`INCONCLUSIVE: the status item has no frame on the bar (${(await parked()) - on.before} more item in the overflow than before the launch), so what it draws can't be read`);
    const failures: string[] = [];
    if (item.title !== SENTENCE) failures.push(`the item's accessible name reads ${JSON.stringify(item.title)}, not ${JSON.stringify(SENTENCE)}`);
    if (item.help !== SENTENCE) failures.push(`the item's tooltip reads ${JSON.stringify(item.help)}, not ${JSON.stringify(SENTENCE)}`);
    const text = besideText(drawn);
    const chars = text.replace(/\s+/g, '').length;
    if (chars > 3) failures.push(`the item draws ${JSON.stringify(text)} (${chars} characters) beside its mark, ${item.frame[2]} pt wide`);
    else if (text !== '2') failures.push(`the item draws ${JSON.stringify(text)} beside its mark, not the count 2, ${item.frame[2]} pt wide`);
    return failures;
  } finally {
    await on?.app.stop();
    await forgetDomains(domains);
  }
}

export async function hubStoppedFailures(): Promise<string[]> {
  const domains: string[] = [];
  let on: OnPlainBar | undefined;
  try {
    on = await onPlainBar(null, domains);
    const up = await namedTwo(on);
    if (up.item?.title !== SENTENCE) throw Error(`INCONCLUSIVE: before the hub stops the item's accessible name reads ${JSON.stringify(up.item?.title ?? null)}${up.item ? '' : ' (no frame on the bar)'}, so the app never showed it the hub's count`);
    await t1531.stopHub(on.w);
    const deadline = Date.now() + 60_000;
    let item: Item | null = null;
    let drawn: Beside | null = null;
    for (;;) {
      item = await itemOf(on.app.pid);
      drawn = item ? await besideTheMark(item.frame) : null;
      if ((item?.title?.startsWith(HUB_DOWN) && drawn && !inkPastMark(drawn).length) || Date.now() > deadline) break;
      await sleep(1000);
    }
    if (!item || !drawn) throw Error('INCONCLUSIVE: with the hub stopped the status item has no frame on the bar, so what it draws can\'t be read');
    const failures: string[] = [];
    const past = inkPastMark(drawn);
    if (past.length) failures.push(`with the hub stopped the item draws ink beside its mark at ${past.map(([a, b]) => `${a}–${b} pt`).join(', ')} into its ${item.frame[2]} pt frame, read as ${JSON.stringify(besideText(drawn))}`);
    if (!item.title?.startsWith(HUB_DOWN)) failures.push(`with the hub stopped the item's accessible name reads ${JSON.stringify(item.title)}, not ${JSON.stringify(HUB_DOWN)}`);
    if (/No hub/.test(`${item.title} ${item.help}`)) failures.push(`with the hub stopped the item's name or tooltip says "No hub": ${JSON.stringify([item.title, item.help])}`);
    return failures;
  } finally {
    await on?.app.stop();
    await forgetDomains(domains);
  }
}
