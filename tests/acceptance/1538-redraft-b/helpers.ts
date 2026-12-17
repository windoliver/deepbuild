import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readFileSync, unlinkSync } from 'node:fs';
import { tmpdir, userInfo } from 'node:os';
import { basename, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll } from 'vitest';
import * as t1531 from '../1531/helpers.ts';
import { access, crowdTheBar, freshApp, HUB_DOWN, itemOf, MIN, POSITION_KEY, probe, quit, storedPosition, storePosition, type Access, type Crowd, type Item, type Rect } from '../1538/helpers.ts';
import { App, blocked, run, sha256, sleep, t26 } from '../1809/helpers.ts';

for (const key of Object.keys(process.env)) if (key.startsWith('GIT_')) delete process.env[key];

export { MIN, POSITION_KEY };
const SUITE = fileURLToPath(new URL('./', import.meta.url));
const BIN = join(tmpdir(), `dd1538b-bin-${userInfo().uid}`);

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

export const COUNT = 2;
export const SENTENCE = '2 asks need you';
const KEPT_VALUE = 400;

export const useCleanup = (): void => {
  afterAll(async () => {
    await t1531.cleanup();
    await t26.cleanup();
  }, 5 * MIN);
};

async function compiled(path: string): Promise<string> {
  mkdirSync(BIN, { recursive: true });
  const out = join(BIN, `${basename(path, '.swift')}-${sha256(readFileSync(path)).slice(0, 12)}`);
  if (!existsSync(out)) {
    const r = await run('swiftc', ['-O', '-module-cache-path', join(BIN, 'swift-cache'), path, '-o', out]);
    if (r.code !== 0) blocked(`${basename(path)} didn't compile: ${r.stderr.slice(-400)}`);
  }
  return out;
}

const freshName = (stem: string): string => `${stem}${randomBytes(4).toString('hex')}`;
const notchRange = (a: Access): string => (a.left && a.right ? `x ${a.left[0] + a.left[2]}–${a.right[0]}` : 'no notch');
const at = (f: Rect): string => `x ${f[0]}–${f[0] + f[2]} (${f[2]} pt wide), y ${f[1]}–${f[1] + f[3]}`;
const centre = (f: Rect): number => f[0] + f[2] / 2;

async function forget(domains: string[], copies: string[]): Promise<void> {
  for (const domain of domains) if ((await run('defaults', ['read', domain])).code === 0) await run('defaults', ['delete', domain]);
  for (const copy of copies) if (existsSync(copy)) unlinkSync(copy);
}

const openAsks = async (w: t1531.World): Promise<number> => t1531.openAsks(await t1531.events(w)).length;

export async function twoAsksWorld(): Promise<t1531.World> {
  const w = await t1531.openWorld();
  t1531.takeOutOurHooks(w);
  if (!(await t1531.openTaskFor(w, 'claude.hooks'))) blocked('with DeepBuild\'s hooks taken out, the hub raised no claude.hooks task in 3 minutes');
  const open = await openAsks(w);
  if (open !== 1) blocked(`before the app reports notifications denied, the hub's record holds ${open} open asks, not one`);
  return w;
}

const envFor = (plant: Plant | null): Record<string, string> => ({ DEEP_APP_NOTIFICATION_SETTING: 'denied', ...(plant ? { DEEP_HUB_PLANT: plant } : {}) });
const launchApp = (w: t1531.World, bin: string, plant: Plant | null): Promise<App> => App.launch(w.home, bin, envFor(plant));

const parkedCount = async (): Promise<number> => (await probe<{ groups: { shown: boolean }[] }>('bar')).groups.filter((g) => !g.shown).length;

export interface Drawn { mark: [number, number] | null; title: [number, number] | null; lines: string[] }
export async function drawnBeside(frame: Rect): Promise<Drawn> {
  const path = join(tmpdir(), `dd1538b-shot-${randomBytes(6).toString('hex')}.png`);
  const shot = await run('/usr/sbin/screencapture', ['-x', `-R${frame.join(',')}`, path]);
  if (shot.code !== 0 || !existsSync(path)) {
    if ((await access()).locked) blocked('the screen locked while the bar was read, so the bar drew nothing a person could read');
    blocked(`screencapture of ${at(frame)} failed: ${shot.stderr.slice(-300)}`);
  }
  try {
    const perPoint = readFileSync(path).readUInt32BE(16) / frame[2];
    const r = await run(await compiled(join(SUITE, 'beside.swift')), [path, String(perPoint)], undefined, 5 * MIN);
    if (r.code !== 0) blocked(`beside failed: ${r.stderr.slice(-300)}`);
    return JSON.parse(r.stdout) as Drawn;
  } finally {
    unlinkSync(path);
  }
}
const textOf = (d: Drawn | null): string => (d?.lines ?? []).join(' ').trim();
const numbersOf = (d: Drawn | null): string[] => textOf(d).match(/\d+/g) ?? [];
const inkWidth = (d: Drawn | null): number => (d?.title ? Math.round((d.title[1] - d.title[0]) * 10) / 10 : 0);

export interface Reading { access: Access; item: Item | null; open: number; drawn: Drawn | null; parkedBefore: number; parkedAfter: number }
export type Verdict = { verdict: 'PASS' | 'FAIL' | 'BLOCKED' | 'INCONCLUSIVE'; why: string };

async function readingOf(app: App, w: t1531.World, parkedBefore: number, ms = 4 * MIN): Promise<Reading> {
  const deadline = Date.now() + ms;
  let item: Item | null = null;
  let drawn: Drawn | null = null;
  let open = 0;
  for (;;) {
    open = await openAsks(w);
    item = await itemOf(app.pid);
    drawn = item ? await drawnBeside(item.frame) : null;
    if ((open === COUNT && numbersOf(drawn).includes(String(COUNT))) || Date.now() > deadline) break;
    await sleep(2000);
  }
  return { access: await access(), item, open, drawn, parkedBefore, parkedAfter: await parkedCount() };
}

function unreadable(r: Reading, notch: boolean): Verdict | null {
  const a = r.access;
  if (!a.ax) return { verdict: 'BLOCKED', why: 'no Accessibility permission: the item\'s frame and name can\'t be read' };
  if (!a.screen) return { verdict: 'BLOCKED', why: 'no Screen Recording permission: the bar\'s pixels can\'t be read' };
  if (a.locked) return { verdict: 'BLOCKED', why: 'the screen is locked: the bar draws nothing a person could read' };
  if (notch && (!a.left || !a.right)) return { verdict: 'BLOCKED', why: `the display ${a.display ?? ''} has no notch: no auxiliaryTopLeftArea or auxiliaryTopRightArea` };
  if (r.open !== COUNT) return { verdict: 'BLOCKED', why: `the hub's record holds ${r.open} open asks, not the ${COUNT} this world is built to hold` };
  return null;
}

export function seenVerdict(r: Reading): Verdict {
  const stop = unreadable(r, true);
  if (stop) return stop;
  const a = r.access;
  if (!r.item) {
    if (r.parkedAfter > r.parkedBefore) return { verdict: 'FAIL', why: `the item has no frame on the bar: it went to the overflow behind the « chevron (${r.parkedAfter - r.parkedBefore} more item there than before the launch), where no one sees the count; the notch covers ${notchRange(a)}` };
    return { verdict: 'INCONCLUSIVE', why: 'the status item has no frame: none in the app\'s AXExtrasMenuBar and nothing new in the overflow' };
  }
  const f = r.item.frame;
  const inside = [a.left!, a.right!].some((area) => f[0] >= area[0] - 0.5 && f[0] + f[2] <= area[0] + area[2] + 0.5 && f[1] >= area[1] - 0.5 && f[1] + f[3] <= area[1] + area[3] + 0.5);
  if (!inside) return { verdict: 'FAIL', why: `the item's frame ${at(f)} is not inside auxiliaryTopLeftArea or auxiliaryTopRightArea; the notch covers ${notchRange(a)}` };
  if (!numbersOf(r.drawn).includes(String(COUNT))) return { verdict: 'FAIL', why: `the screen's pixels at the item's frame ${at(f)} read ${JSON.stringify(textOf(r.drawn))} beside its mark, not the count ${COUNT} the hub's record holds; the notch covers ${notchRange(a)}` };
  return { verdict: 'PASS', why: `the pixels at ${at(f)} read ${JSON.stringify(textOf(r.drawn))} beside its mark` };
}

export function unseenConditions(real: Reading): [string, Reading][] {
  return [
    ['a display with no notch', { ...real, access: { ...real.access, left: null, right: null } }],
    ['a locked screen', { ...real, access: { ...real.access, locked: true } }],
    ['no Accessibility permission', { ...real, access: { ...real.access, ax: false }, item: null }],
    ['no Screen Recording permission', { ...real, access: { ...real.access, screen: false }, drawn: null }],
    ['a status item with no frame', { ...real, item: null, parkedAfter: real.parkedBefore }],
  ];
}

const stopped = (v: Verdict, when = ''): void => {
  if (v.verdict === 'BLOCKED' || v.verdict === 'INCONCLUSIVE') throw Error(`${v.verdict}: ${when}${v.why}`);
};

export async function crowdedReading(): Promise<Reading> {
  const copies: string[] = [];
  const domains: string[] = [];
  let crowd: Crowd | undefined;
  let app: App | undefined;
  try {
    const { name, bin } = await freshApp('plain');
    copies.push(bin);
    domains.push(name);
    const w = await twoAsksWorld();
    if (await storedPosition(name) !== null) blocked(`the fresh name ${name} already holds a stored position`);
    crowd = await crowdTheBar();
    const parkedBefore = await parkedCount();
    app = await launchApp(w, bin, null);
    return await readingOf(app, w, parkedBefore);
  } finally {
    await app?.stop();
    await crowd?.stop();
    await forget(domains, copies);
  }
}

export async function draggedFailures(plant: Plant | null): Promise<string[]> {
  const copies: string[] = [];
  const domains: string[] = [];
  let crowd: Crowd | undefined;
  let app: App | undefined;
  let again: App | undefined;
  try {
    const { name, bin } = await freshApp(plant ? 'env-plants' : 'plain');
    copies.push(bin);
    domains.push(name);
    const w = await twoAsksWorld();
    if (await storedPosition(name) !== null) blocked(`the fresh name ${name} already holds a stored position`);
    crowd = await crowdTheBar();
    const parkedBefore = await parkedCount();
    app = await launchApp(w, bin, plant);
    const first = await readingOf(app, w, parkedBefore);
    const seen = seenVerdict(first);
    stopped(seen, 'before the drag, ');
    if (seen.verdict === 'FAIL') return [`before the drag: ${seen.why}`];
    const atLaunch = await storedPosition(name);
    const from = first.item!.frame;
    const target = crowd.frames.reduce((best, f) => (f[0] > best[0] ? f : best), crowd.frames[0]!);
    await probe('drag', String(centre(from)), String(from[1] + from[3] / 2), String(target[0] + target[2] - 3), String(target[1] + target[3] / 2));
    await sleep(3000);
    const dragged = (await itemOf(app.pid))?.frame;
    if (!dragged) throw Error(`INCONCLUSIVE: after the Cmd-drag the item has no frame on the bar (it was at ${at(from)})`);
    if (Math.abs(centre(dragged) - centre(from)) < from[2]) throw Error(`INCONCLUSIVE: the Cmd-drag from ${at(from)} to x ${target[0] + target[2] - 3} moved the item less than its width: it is at ${at(dragged)}`);
    await quit(app);
    const left = await storedPosition(name);
    const parkedAgain = await parkedCount();
    again = await launchApp(w, bin, plant);
    const back = await readingOf(again, w, parkedAgain);
    const stored = await storedPosition(name);
    const went = back.item ? at(back.item.frame) : 'no frame on the bar';
    const failures: string[] = [];
    if (atLaunch !== null) failures.push(`the app stored its own position ${atLaunch} under ${POSITION_KEY} at its launch, where none was stored; the item went to ${went}, dragged to ${at(dragged)}`);
    else if (stored !== left) failures.push(`the app stored its own position ${stored} under ${POSITION_KEY} at its second launch, where the drag and the quit left ${left}; the item went to ${went}, dragged to ${at(dragged)}`);
    const reopened = seenVerdict(back);
    stopped(reopened, 'after quitting and launching again, ');
    if (reopened.verdict === 'FAIL') failures.push(`after quitting and launching again: ${reopened.why}`);
    else if (Math.abs(centre(back.item!.frame) - centre(dragged)) > dragged[2]) failures.push(`after quitting and launching again the item went to ${went}, not the dragged place ${at(dragged)}`);
    return failures;
  } finally {
    await again?.stop();
    await app?.stop();
    await crowd?.stop();
    await forget(domains, copies);
  }
}

async function standInFrame(name: string): Promise<{ frame: Rect | null; copy: string }> {
  mkdirSync(BIN, { recursive: true });
  const copy = join(BIN, name);
  copyFileSync(await compiled(join(SUITE, '../1538/crowd.swift')), copy);
  const child = spawn(copy, ['two'], { stdio: ['ignore', 'pipe', 'ignore'] });
  t26.own(child.pid);
  await new Promise<void>((resolve) => { child.stdout!.once('data', () => resolve()); child.once('exit', () => resolve()); });
  await sleep(2500);
  const frame = (await probe<Item[]>('item', String(child.pid))).find((i) => i.frame[2] > 0)?.frame ?? null;
  child.kill('SIGTERM');
  for (let n = 0; n < 60 && child.exitCode === null && child.signalCode === null; n++) await sleep(50);
  if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL');
  await sleep(1500);
  return { frame, copy };
}

export async function keptFailures(): Promise<string[]> {
  const copies: string[] = [];
  const domains: string[] = [];
  let crowd: Crowd | undefined;
  let app: App | undefined;
  try {
    const { name, bin } = await freshApp('plain');
    copies.push(bin);
    domains.push(name);
    const w = await twoAsksWorld();
    await storePosition(name, KEPT_VALUE);
    crowd = await crowdTheBar();
    const standIn = freshName('standin');
    domains.push(standIn);
    await storePosition(standIn, KEPT_VALUE);
    const there = await standInFrame(standIn);
    copies.push(there.copy);
    if (!there.frame) blocked(`a plain status item holding ${POSITION_KEY} = ${KEPT_VALUE} has no frame on the crowded bar, so there is no place to compare with`);
    const parkedBefore = await parkedCount();
    app = await launchApp(w, bin, null);
    const reading = await readingOf(app, w, parkedBefore);
    const failures: string[] = [];
    const held = await storedPosition(name);
    if (held === null || Number(held) !== KEPT_VALUE) failures.push(`after the launch ${POSITION_KEY} reads ${held}, not the ${KEPT_VALUE} it held`);
    const seen = seenVerdict(reading);
    stopped(seen);
    if (seen.verdict === 'FAIL') failures.push(seen.why);
    else {
      const f = reading.item!.frame;
      if (Math.abs(f[0] + f[2] - (there.frame![0] + there.frame![2])) > f[2]) failures.push(`the item opened at ${at(f)}, not where a status item holding ${KEPT_VALUE} opens on this bar, ${at(there.frame!)}`);
    }
    await quit(app);
    const afterQuit = await storedPosition(name);
    if (afterQuit === null || Number(afterQuit) !== KEPT_VALUE) failures.push(`after quitting ${POSITION_KEY} reads ${afterQuit}, not the ${KEPT_VALUE} it held`);
    return failures;
  } finally {
    await app?.stop();
    await crowd?.stop();
    await forget(domains, copies);
  }
}

export interface Narrow { up: string[]; down: string[] }
export async function narrowRun(plant: Plant | null, stopTheHub: boolean): Promise<Narrow> {
  const copies: string[] = [];
  const domains: string[] = [];
  let app: App | undefined;
  try {
    const { name, bin } = await freshApp(plant ? 'env-plants' : 'plain');
    copies.push(bin);
    domains.push(name);
    const w = await twoAsksWorld();
    app = await launchApp(w, bin, plant);
    const up = await readingOf(app, w, await parkedCount());
    const stop = unreadable(up, false);
    if (stop) stopped(stop);
    if (!up.item) throw Error('INCONCLUSIVE: the status item has no frame on the bar, so what it draws can\'t be read');
    const upFailures: string[] = [];
    if (up.item.title !== SENTENCE) upFailures.push(`the item's accessible name reads ${JSON.stringify(up.item.title)}, not ${JSON.stringify(SENTENCE)}`);
    if (up.item.help !== SENTENCE) upFailures.push(`the item's tooltip reads ${JSON.stringify(up.item.help)}, not ${JSON.stringify(SENTENCE)}`);
    const text = textOf(up.drawn);
    const chars = text.replace(/\s+/g, '');
    if (chars.length > 3) upFailures.push(`the item draws ${JSON.stringify(text)} (${chars.length} characters) beside its mark, ${up.item.frame[2]} pt wide`);
    else if (chars !== String(COUNT)) upFailures.push(`the item draws ${JSON.stringify(text)} beside its mark, not the count ${COUNT}, ${up.item.frame[2]} pt wide`);
    if (!stopTheHub) return { up: upFailures, down: [] };
    await t1531.stopHub(w);
    const deadline = Date.now() + 60_000;
    let item: Item | null = null;
    let drawn: Drawn | null = null;
    for (;;) {
      item = await itemOf(app.pid);
      drawn = item ? await drawnBeside(item.frame) : null;
      if ((item && !drawn?.title && item.title?.startsWith(HUB_DOWN)) || Date.now() > deadline) break;
      await sleep(1000);
    }
    if ((await access()).locked) return { up: upFailures, down: ['BLOCKED: the screen locked while the bar was read with the hub stopped'] };
    if (!item) return { up: upFailures, down: ['INCONCLUSIVE: with the hub stopped the status item has no frame on the bar, so what it draws can\'t be read'] };
    const down: string[] = [];
    if (drawn?.title) down.push(`with the hub stopped the item draws ${inkWidth(drawn)} pt of ink beside its mark, read as ${JSON.stringify(textOf(drawn))}, where its title should hold no digit (a 0, 3 or 6 reads as nothing), ${item.frame[2]} pt wide`);
    if (!item.title?.startsWith(HUB_DOWN)) down.push(`with the hub stopped the item's accessible name reads ${JSON.stringify(item.title)}, not ${JSON.stringify(HUB_DOWN)}`);
    return { up: upFailures, down };
  } finally {
    await app?.stop();
    await forget(domains, copies);
  }
}
