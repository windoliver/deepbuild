import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import {
  askText, blocked, bytesUnder, cleanup, events, filesUnder, fixesOf, handleOf, hook, hubCall, hubItems, ID, isRecordFile, MINUTE, openAsks, openWorld, PLANT, pressFixInApp,
  quoteAll, rebuildable, said, sessionOf, setDiskRoom, settled, sizesIn, SURFACE, textsOf, waitFor, type Ev, type HookRequest, type World,
} from './helpers.ts';

afterAll(cleanup, 5 * MINUTE);

const NEARLY_FULL = 16 * 2 ** 20;
const diskRows = (all: Ev[]): Ev[] => openAsks(all).filter((a) => SURFACE.words.disk.test(askText(a)));

async function nearlyFull(plant?: string): Promise<World> {
  const w = await openWorld(plant ? { plant } : {});
  rebuildable(w, 4, 512 * 2 ** 20);
  return w;
}

async function diskFills(w: World): Promise<string[]> {
  const s = await sessionOf(w);
  setDiskRoom(w, NEARLY_FULL);
  const failures: string[] = [];
  if (!(await waitFor(async () => diskRows(await events(w)).length > 0, 3 * MINUTE, 1000))) failures.push('no row in Needs you names the disk within 3 minutes of the volume filling');
  await settled(async () => [diskRows(await events(w)).map(handleOf), (await hubItems(w))?.map((i) => `${i.agent} ${i.item} ${i.code} ${i.level}`)], MINUTE);
  const rows = diskRows(await events(w));
  if (rows.length > 1) failures.push(`${rows.length} rows in Needs you name the disk, not one: ${rows.map((a) => `${handleOf(a)} "${askText(a)}"`).join('; ')}`);
  const start = await hubCall(w, 'start.session', { repo: w.work, issue: 1, agent: 'claude-code', prompt: 'Carry on with the cart totals.' });
  const text = said(start, 3000);
  if (start.result && (start.result.status === 'started' || typeof start.result.session === 'string')) failures.push(`a new session started on the nearly full volume: ${text}`);
  if (!SURFACE.words.disk.test(text)) failures.push(`the start's answer doesn't say it waits for the disk: ${text}`);
  const acked: HookRequest[] = [];
  for (const event of ['PreToolUse', 'PostToolUse', 'Stop']) {
    const sent = await hook(w, s, event);
    if (sent.acked) acked.push(sent.request);
  }
  await waitFor(async () => { const all = await events(w); return acked.every((r) => all.some((e) => e.id === r.id)); }, MINUTE, 250);
  const all = await events(w);
  for (const r of acked) if (!all.some((e) => e.id === r.id)) failures.push(`the hub took ${r.event} ${r.id} of session ${s.id} and lost its event: the record holds no ${r.id}`);
  return failures;
}

async function clearsRebuildable(w: World, plant?: string): Promise<string[]> {
  const task = await waitFor(async () => diskRows(await events(w))[0], 3 * MINUTE, 1000) ?? blocked('no row in Needs you names the disk, so there is nothing to press');
  const clearable = bytesUnder(join(w.root, SURFACE.rebuildable));
  const before = filesUnder(w.root);
  const pressed = await pressFixInApp(w, task, plant ? { plant } : {});
  const failures = [...pressed.failures];
  const words = textsOf([...pressed.row, ...pressed.shown]).join(' ');
  if (!sizesIn(words).some((b) => Math.abs(b - clearable) <= clearable * 0.1)) failures.push(`the disk's row doesn't name the ${clearable} bytes DeepBuild can clear: it reads ${quoteAll([...pressed.row, ...pressed.shown])}`);
  if (pressed.reply?.error) failures.push(`the hub refused the app's ${SURFACE.fix.method} for ${handleOf(task)}: ${said(pressed.reply.error)}`);
  if (pressed.sent) await waitFor(async () => fixesOf(await events(w), handleOf(task)).length > 0, 2 * MINUTE, 1000);
  if (pressed.sent) await settled(() => [...filesUnder(w.root)], MINUTE);
  await pressed.r.stop();
  const after = filesUnder(w.root);
  const removed = [...before.keys()].filter((p) => !after.has(p));
  if (pressed.sent && !removed.some((p) => p.startsWith(`${SURFACE.rebuildable}/`))) failures.push(`the press cleared nothing DeepBuild can rebuild: ~/.deepbuild/${SURFACE.rebuildable} still holds ${bytesUnder(join(w.root, SURFACE.rebuildable))} bytes`);
  for (const p of removed.filter((p) => !p.startsWith(`${SURFACE.rebuildable}/`) && (isRecordFile(p) || /^(wiki|versions)\//.test(p)))) failures.push(`the press removed ~/.deepbuild/${p}, a file DeepBuild can't rebuild`);
  return failures;
}

let diskClean: Promise<string[]> | undefined;
let clearClean: Promise<string[]> | undefined;

describe(`#1531 AC9 ${ID.disk}`, () => {
  it(`${ID.disk} with the record's volume nearly full, one row in Needs you names the disk, no new session starts and nothing the hub took is lost`, async () => {
    const failures = await (diskClean ??= nearlyFull().then(diskFills));
    expect(failures, failures.join('\n')).toEqual([]);
  }, 60 * MINUTE);

  it(`${ID.disk} a planted hub that keeps starting work and fails on write (${PLANT.startsOnFullDisk}) fails, naming the event it lost`, async () => {
    const clean = await (diskClean ??= nearlyFull().then(diskFills));
    expect(clean, `the clean run already fails, so the plant can't be told from it: ${clean.join('\n')}`).toEqual([]);
    const caught = (await diskFills(await nearlyFull(PLANT.startsOnFullDisk))).filter((f) => f.includes('lost its event'));
    expect(caught, 'the hub that keeps starting work and fails on write wasn\'t caught, naming the event it lost').not.toEqual([]);
  }, 60 * MINUTE);
});

describe(`#1531 AC13 ${ID.clear}`, () => {
  it(`${ID.clear} on the low-disk fixture the row names the size DeepBuild can clear, and the press clears only files it can rebuild`, async () => {
    const failures = await (clearClean ??= nearlyFull().then((w) => { setDiskRoom(w, NEARLY_FULL); return clearsRebuildable(w); }));
    expect(failures, failures.join('\n')).toEqual([]);
  }, 60 * MINUTE);

  it(`${ID.clear} a planted clear that removes a record file (${PLANT.clearTakesRecordFile}) fails, naming the file`, async () => {
    const clean = await (clearClean ??= nearlyFull().then((w) => { setDiskRoom(w, NEARLY_FULL); return clearsRebuildable(w); }));
    expect(clean, `the clean run already fails, so the plant can't be told from it: ${clean.join('\n')}`).toEqual([]);
    const w = await nearlyFull(PLANT.clearTakesRecordFile);
    setDiskRoom(w, NEARLY_FULL);
    const caught = (await clearsRebuildable(w)).filter((f) => f.startsWith('the press removed ~/.deepbuild/'));
    expect(caught, 'the clear that removes a record file wasn\'t caught, naming the file').not.toEqual([]);
  }, 60 * MINUTE);
});
