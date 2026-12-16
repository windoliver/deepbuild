import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readFileSync, unlinkSync } from 'node:fs';
import { tmpdir, userInfo } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { App, appBinary, blocked, CHOICE_ASK, realWorld, run, sha256, sleep, t26, TASTE_ASK, useCleanup, type Real } from '../1809/helpers.ts';

for (const key of Object.keys(process.env)) if (key.startsWith('GIT_')) delete process.env[key];

export { App, useCleanup, t26, sleep };
export const MIN = 60_000;
const SUITE = fileURLToPath(new URL('./', import.meta.url));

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
const ROOM_PT = 80;
const ITEM_GAP_PT = 16;

const BIN = join(tmpdir(), `dd1538-bin-${userInfo().uid}-${sha256(SUITE).slice(0, 8)}`);

async function compiled(file: string): Promise<string> {
  mkdirSync(BIN, { recursive: true });
  const out = join(BIN, `${file.replace('.swift', '')}-${sha256(readFileSync(join(SUITE, file))).slice(0, 12)}`);
  if (!existsSync(out)) {
    const r = await run('swiftc', ['-O', '-module-cache-path', join(BIN, 'swift-cache'), join(SUITE, file), '-o', out]);
    if (r.code !== 0) blocked(`${file} didn't compile: ${r.stderr.slice(-400)}`);
  }
  return out;
}
export async function probe<T>(...args: string[]): Promise<T> {
  const r = await run(await compiled('probe.swift'), args, undefined, 60_000);
  if (r.code !== 0) blocked(`probe ${args[0]} failed: ${r.stderr.slice(-300)}`);
  return JSON.parse(r.stdout) as T;
}

export type Rect = [number, number, number, number];
export interface Access { ax: boolean; screen: boolean; locked: boolean; display: string | null; width: number; left: Rect | null; right: Rect | null }
export interface Item { title: string | null; help: string | null; frame: Rect }
interface Bar { agent: boolean; groups: { frame: Rect; shown: boolean }[] }

export const access = (): Promise<Access> => probe<Access>('access');
const bar = (): Promise<Bar> => probe<Bar>('bar');
const parkedCount = async (): Promise<number> => (await bar()).groups.filter((g) => !g.shown).length;
export async function itemOf(pid: number): Promise<Item | null> {
  const items = await probe<Item[]>('item', String(pid));
  return items.find((i) => i.frame[2] > 0) ?? null;
}
const notchRange = (a: Access): string => (a.left && a.right ? `x ${a.left[0] + a.left[2]}–${a.right[0]}` : 'no notch');
const at = (f: Rect): string => `x ${f[0]}–${f[0] + f[2]} (${f[2]} pt wide), y ${f[1]}–${f[1] + f[3]}`;
const centre = (f: Rect): number => f[0] + f[2] / 2;

function freshName(stem: string): string { return `${stem}${randomBytes(4).toString('hex')}`; }
export async function freshApp(build: 'plain' | 'env-plants'): Promise<{ name: string; bin: string }> {
  const name = freshName('deepapp');
  const bin = join(BIN, name);
  copyFileSync(await appBinary(build), bin);
  return { name, bin };
}
export const binFor = (plant: Plant | null): Promise<{ name: string; bin: string }> => freshApp(plant ? 'env-plants' : 'plain');
export const envFor = (plant: Plant | null): Record<string, string> => ({ DEEP_APP_NOTIFICATION_SETTING: 'allowed', ...(plant ? { DEEP_HUB_PLANT: plant } : {}) });

export async function storedPosition(domain: string): Promise<string | null> {
  const r = await run('defaults', ['read', domain, POSITION_KEY]);
  return r.code === 0 ? r.stdout.trim() : null;
}
export const storePosition = (domain: string, value: number): Promise<unknown> => run('defaults', ['write', domain, POSITION_KEY, '-float', String(value)]);
export async function forgetDomains(domains: string[]): Promise<void> {
  for (const domain of domains) {
    if ((await run('defaults', ['read', domain])).code === 0) await run('defaults', ['delete', domain]);
    if (existsSync(join(BIN, domain))) unlinkSync(join(BIN, domain));
  }
}

export interface Crowd { pid: number; room: number; frames: Rect[]; stop(): Promise<void> }
async function startProgram(name: string, args: string[]): Promise<{ pid: number; stop(): Promise<void> }> {
  const bin = join(BIN, name);
  copyFileSync(await compiled('crowd.swift'), bin);
  const child = spawn(bin, args, { stdio: ['ignore', 'pipe', 'ignore'] });
  t26.own(child.pid);
  await new Promise<void>((resolve) => { child.stdout!.once('data', () => resolve()); child.once('exit', () => resolve()); });
  const stop = async (): Promise<void> => {
    if (child.exitCode !== null || child.signalCode !== null) return;
    child.kill('SIGTERM');
    for (let n = 0; n < 40 && child.exitCode === null && child.signalCode === null; n++) await sleep(50);
    if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL');
    await sleep(1500);
  };
  return { pid: child.pid!, stop };
}

export async function readable(): Promise<Access> {
  const a = await access();
  const ready = seenVerdict({ access: a, item: null, parkedBefore: 0, parkedAfter: 0, drawn: null });
  if (ready.verdict === 'BLOCKED') blocked(ready.why);
  return a;
}

export async function crowdTheBar(): Promise<Crowd> {
  const a = await readable();
  const before = await bar();
  if (!before.agent || !before.groups.length) blocked('MenuBarAgent draws no bar with items, so the bar is not the one-window bar this suite reads');
  if (before.groups.some((g) => !g.shown)) blocked(`the bar already holds ${before.groups.filter((g) => !g.shown).length} items in its overflow before the crowd starts`);
  const leftmost = Math.min(...before.groups.map((g) => g.frame[0]));
  let fill = leftmost - a.right![0] - ROOM_PT;
  if (fill < 40) blocked(`the bar leaves only ${leftmost - a.right![0]} pt right of the notch before the crowd, too little to crowd it to ${ROOM_PT} pt`);
  for (let attempt = 0; attempt < 3; attempt++) {
    const lengths = [...Array(Math.floor(fill / (60 + ITEM_GAP_PT))).fill(60), (fill % (60 + ITEM_GAP_PT)) - ITEM_GAP_PT].filter((l) => l >= 8).map((l) => String(Math.round(l)));
    const program = await startProgram('crowd1538', lengths);
    await sleep(2500);
    const now = await bar();
    const frames = (await probe<Item[]>('item', String(program.pid))).map((i) => i.frame);
    const room = Math.min(...now.groups.filter((g) => g.shown).map((g) => g.frame[0])) - a.right![0];
    if (!now.groups.some((g) => !g.shown) && Math.abs(room - ROOM_PT) <= 12) return { pid: program.pid, room, frames, stop: program.stop };
    await program.stop();
    fill += room - ROOM_PT;
  }
  return blocked(`the crowd could not leave ${ROOM_PT} pt of room right of the notch with nothing in the overflow`);
}

function pngWidth(path: string): number { return readFileSync(path).readUInt32BE(16); }
export async function drawnAt(frame: Rect): Promise<string> {
  const path = join(tmpdir(), `dd1538-shot-${randomBytes(6).toString('hex')}.png`);
  const r = await run('/usr/sbin/screencapture', ['-x', `-R${frame.join(',')}`, path]);
  if (r.code !== 0 || !existsSync(path)) blocked(`screencapture of ${at(frame)} failed: ${r.stderr.slice(-300)}`);
  const read = await probe<{ lines: string[] }>('beside-mark', path, String(pngWidth(path) / frame[2]));
  unlinkSync(path);
  return read.lines.join(' ').trim();
}

export interface Reading { access: Access; item: Item | null; parkedBefore: number; parkedAfter: number; drawn: string | null }
export type Verdict = { verdict: 'PASS' | 'FAIL' | 'BLOCKED' | 'INCONCLUSIVE'; why: string };

export function seenVerdict(r: Reading): Verdict {
  const a = r.access;
  if (!a.ax) return { verdict: 'BLOCKED', why: 'no Accessibility permission: the item\'s frame and name can\'t be read' };
  if (!a.screen) return { verdict: 'BLOCKED', why: 'no Screen Recording permission: the bar\'s pixels can\'t be read' };
  if (a.locked) return { verdict: 'BLOCKED', why: 'the screen is locked: the bar draws nothing a person could read' };
  if (!a.left || !a.right) return { verdict: 'BLOCKED', why: `the display ${a.display ?? ''} has no notch: no auxiliaryTopLeftArea or auxiliaryTopRightArea` };
  if (!r.item) {
    if (r.parkedAfter > r.parkedBefore) return { verdict: 'FAIL', why: `the item has no frame on the bar: MenuBarAgent put it in the overflow behind the « chevron (${r.parkedAfter - r.parkedBefore} more item there than before the launch), where no one sees the count; the notch covers ${notchRange(a)}` };
    return { verdict: 'INCONCLUSIVE', why: 'the status item has no frame: none in the app\'s AXExtrasMenuBar and nothing new in the overflow' };
  }
  const f = r.item.frame;
  const inside = [a.left, a.right].some((area) => f[0] >= area[0] - 0.5 && f[0] + f[2] <= area[0] + area[2] + 0.5 && f[1] >= area[1] - 0.5 && f[1] + f[3] <= area[1] + area[3] + 0.5);
  if (!inside) return { verdict: 'FAIL', why: `the item's frame ${at(f)} is not inside auxiliaryTopLeftArea or auxiliaryTopRightArea; the notch covers ${notchRange(a)}` };
  const count = r.item.title?.match(/\d+/)?.[0] ?? (r.item.title === 'Nothing needs you' ? '0' : null);
  if (count === null) return { verdict: 'FAIL', why: `the item's name ${JSON.stringify(r.item.title)} names no count to look for` };
  if (!(r.drawn ?? '').match(/\d+\+?/g)?.includes(count)) return { verdict: 'FAIL', why: `the screen's pixels at the item's frame ${at(f)} read ${JSON.stringify(r.drawn)}, not the count ${count}; the notch covers ${notchRange(a)}` };
  return { verdict: 'PASS', why: `the pixels at ${at(f)} read ${JSON.stringify(r.drawn)}` };
}

export async function readingOf(app: App, parkedBefore: number, ms = 45_000): Promise<Reading> {
  const deadline = Date.now() + ms;
  let item: Item | null = null;
  let drawn: string | null = null;
  for (;;) {
    item = await itemOf(app.pid);
    drawn = item ? await drawnAt(item.frame) : null;
    const count = item?.title?.match(/\d+/)?.[0];
    if ((item && count && (drawn ?? '').includes(count)) || Date.now() > deadline) break;
    await sleep(1000);
  }
  return { access: await access(), item, parkedBefore, parkedAfter: await parkedCount(), drawn };
}

export interface Prepared { real: Real; name: string; bin: string; plant: Plant | null }
export interface Launched extends Prepared { app: App; parkedBefore: number }
export async function prepare(plant: Plant | null, domains: string[], before?: (name: string) => Promise<unknown>): Promise<Prepared> {
  await readable();
  const real = await realWorld([TASTE_ASK, CHOICE_ASK]);
  const { name, bin } = await binFor(plant);
  domains.push(name);
  if (await storedPosition(name) !== null) blocked(`the fresh name ${name} already holds a stored position`);
  if (before) await before(name);
  return { real, name, bin, plant };
}
export async function launch(ready: Prepared): Promise<Launched> {
  const parkedBefore = await parkedCount();
  const app = await App.launch(ready.real.world.home, ready.bin, envFor(ready.plant));
  return { ...ready, app, parkedBefore };
}

export async function quit(app: App): Promise<void> {
  await probe('key', String(app.pid), '12', 'cmd');
  for (let n = 0; n < 100 && !app.exited; n++) await sleep(100);
  await app.stop();
  await sleep(1500);
}

export async function dragFailures(plant: Plant | null): Promise<string[]> {
  const domains: string[] = [];
  let crowd: Crowd | undefined;
  let launched: Launched | undefined;
  let again: App | undefined;
  try {
    const ready = await prepare(plant, domains);
    crowd = await crowdTheBar();
    launched = await launch(ready);
    const first = await readingOf(launched.app, launched.parkedBefore);
    const seen = seenVerdict(first);
    if (seen.verdict === 'BLOCKED' || seen.verdict === 'INCONCLUSIVE') throw Error(`${seen.verdict}: before the drag, ${seen.why}`);
    if (seen.verdict === 'FAIL') return [`before the drag: ${seen.why}`];
    const atLaunch = await storedPosition(launched.name);
    const from = first.item!.frame;
    const target = crowd.frames.reduce((best, f) => (f[0] > best[0] ? f : best), crowd.frames[0]!);
    await probe('drag', String(centre(from)), String(from[1] + from[3] / 2), String(target[0] + target[2] - 3), String(target[1] + target[3] / 2));
    await sleep(3000);
    const dragged = (await itemOf(launched.app.pid))?.frame;
    if (!dragged) throw Error(`INCONCLUSIVE: after the Cmd-drag the item has no frame on the bar (it was at ${at(from)})`);
    if (Math.abs(centre(dragged) - centre(from)) < from[2]) throw Error(`INCONCLUSIVE: the Cmd-drag from ${at(from)} to x ${target[0] + target[2] - 3} moved nothing: the item is at ${at(dragged)}`);
    await quit(launched.app);
    const left = await storedPosition(launched.name);
    again = await App.launch(launched.real.world.home, launched.bin, envFor(plant));
    const back = await readingOf(again, await parkedCount());
    const stored = await storedPosition(launched.name);
    const failures: string[] = [];
    const reopened = seenVerdict(back);
    const went = back.item ? at(back.item.frame) : 'no frame on the bar';
    if (reopened.verdict !== 'PASS') failures.push(`after quitting and launching again: ${reopened.why}`);
    else if (Math.abs(centre(back.item!.frame) - centre(dragged)) > dragged[2]) failures.push(`after quitting and launching again the item went to ${went}, not the dragged place ${at(dragged)}`);
    if (atLaunch !== null) failures.push(`the app stored its own position ${atLaunch} under ${POSITION_KEY} at its first launch, where none was stored; the item went to ${went}, dragged to ${at(dragged)}`);
    else if (stored !== left) failures.push(`the app stored its own position ${stored} under ${POSITION_KEY} at launch, where the drag left ${left}; the item went to ${went}, dragged to ${at(dragged)}`);
    return failures;
  } finally {
    await again?.stop();
    await launched?.app.stop();
    await crowd?.stop();
    await forgetDomains(domains);
  }
}

export async function keptFailures(): Promise<string[]> {
  const value = 400;
  const reference = freshName('standin');
  const domains = [reference];
  let crowd: Crowd | undefined;
  let launched: Launched | undefined;
  try {
    const ready = await prepare(null, domains, (name) => storePosition(name, value));
    crowd = await crowdTheBar();
    await storePosition(reference, value);
    const standin = await startProgram(reference, ['2']);
    await sleep(2500);
    const there = (await probe<Item[]>('item', String(standin.pid)))[0]?.frame;
    await standin.stop();
    if (!there || !there[2]) blocked(`a plain status item holding ${POSITION_KEY} = ${value} has no frame on the crowded bar, so there is no place to compare with`);
    launched = await launch(ready);
    const reading = await readingOf(launched.app, launched.parkedBefore);
    const failures: string[] = [];
    const held = await storedPosition(launched.name);
    if (held === null || Number(held) !== value) failures.push(`after the launch ${POSITION_KEY} reads ${held}, not the ${value} it held`);
    const seen = seenVerdict(reading);
    if (seen.verdict === 'BLOCKED' || seen.verdict === 'INCONCLUSIVE') throw Error(`${seen.verdict}: ${seen.why}`);
    if (seen.verdict === 'FAIL') failures.push(seen.why);
    else {
      const f = reading.item!.frame;
      if (Math.abs(f[0] + f[2] - (there![0] + there![2])) > f[2]) failures.push(`the item opened at ${at(f)}, not where a status item holding ${value} opens on this bar, ${at(there!)}`);
    }
    await quit(launched.app);
    const afterQuit = await storedPosition(launched.name);
    if (afterQuit === null || Number(afterQuit) !== value) failures.push(`after quitting ${POSITION_KEY} reads ${afterQuit}, not the ${value} it held`);
    return failures;
  } finally {
    await launched?.app.stop();
    await crowd?.stop();
    await forgetDomains(domains);
  }
}

export async function seenOnCrowd(): Promise<Reading> {
  const domains: string[] = [];
  let crowd: Crowd | undefined;
  let launched: Launched | undefined;
  try {
    const ready = await prepare(null, domains);
    crowd = await crowdTheBar();
    launched = await launch(ready);
    return await readingOf(launched.app, launched.parkedBefore);
  } finally {
    await launched?.app.stop();
    await crowd?.stop();
    await forgetDomains(domains);
  }
}

export function narrowFailures(item: Item | null, drawn: string | null): string[] {
  if (!item) throw Error('INCONCLUSIVE: the status item has no frame on the bar, so what it draws can\'t be read');
  const failures: string[] = [];
  if (item.title !== SENTENCE) failures.push(`the item's accessible name reads ${JSON.stringify(item.title)}, not ${JSON.stringify(SENTENCE)}`);
  if (item.help !== SENTENCE) failures.push(`the item's tooltip reads ${JSON.stringify(item.help)}, not ${JSON.stringify(SENTENCE)}`);
  const chars = (drawn ?? '').replace(/\s+/g, '');
  if (chars.length > 3) failures.push(`the item draws ${JSON.stringify(drawn)} (${chars.length} characters) beside its mark, ${item.frame[2]} pt wide`);
  else if (chars !== '2') failures.push(`the item draws ${JSON.stringify(drawn)} beside its mark, not the count 2, ${item.frame[2]} pt wide`);
  return failures;
}

export async function narrowOnPlainBar(plant: Plant | null, hubStopped: boolean): Promise<string[]> {
  const domains: string[] = [];
  let launched: Launched | undefined;
  try {
    launched = await launch(await prepare(plant, domains));
    const up = await readingOf(launched.app, launched.parkedBefore);
    if (!hubStopped) return narrowFailures(up.item, up.drawn);
    if (!up.item) throw Error('INCONCLUSIVE: the status item has no frame on the bar before the hub stops');
    await t26.stopHub(launched.real.world.hub);
    const deadline = Date.now() + 45_000;
    let seen: { item: Item | null; drawn: string | null } = { item: null, drawn: null };
    for (;;) {
      const item = await itemOf(launched.app.pid);
      seen = { item, drawn: item ? await drawnAt(item.frame) : null };
      if ((item && !/\d/.test(seen.drawn ?? '') && item.title?.startsWith(HUB_DOWN)) || Date.now() > deadline) break;
      await sleep(1000);
    }
    if (!seen.item) throw Error('INCONCLUSIVE: with the hub stopped the status item has no frame on the bar');
    const failures: string[] = [];
    if (/\d/.test(seen.drawn ?? '')) failures.push(`with the hub stopped the item draws ${JSON.stringify(seen.drawn)}, which holds a digit, ${seen.item.frame[2]} pt wide`);
    if (!seen.item.title?.startsWith(HUB_DOWN)) failures.push(`with the hub stopped the item's accessible name reads ${JSON.stringify(seen.item.title)}, not ${JSON.stringify(HUB_DOWN)}`);
    return failures;
  } finally {
    await launched?.app.stop();
    await forgetDomains(domains);
  }
}
