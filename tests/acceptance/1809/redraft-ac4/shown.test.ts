import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import * as t1531 from '../../1531/helpers.ts';
import { App, appBinary, askAt, blocked, closedWindowFailures, doorFailure, ID, MIN, run, SCREENS, settled, sha256, titleFailures, useCleanup, type StatusItem } from '../helpers.ts';

useCleanup();
afterAll(() => t1531.cleanup(), 5 * MIN);

const FOLDER = join(SCREENS, 'redraft-ac4');
const TASTE = new URL('./TASTE.json', import.meta.url);
interface Taste { verdict?: string | null; files?: Record<string, string>; note?: string }
const sorted = (files: Record<string, string>): string => JSON.stringify(Object.fromEntries(Object.entries(files).sort()));

async function notificationsOffWithTwoAsksOpen(): Promise<t1531.World> {
  const w = await t1531.openWorld();
  t1531.takeOutOurHooks(w);
  if (!(await t1531.openTaskFor(w, 'claude.hooks'))) blocked('with DeepBuild\'s hooks taken out, the hub raised no claude.hooks task in 3 minutes to stand for one open ask');
  const open = t1531.openAsks(await t1531.events(w)).map(t1531.handleOf);
  if (open.length !== 1) blocked(`before the app reports notifications denied, the world holds ${open.length} open asks, not one: ${JSON.stringify(open)}`);
  return w;
}

async function openAsksNow(w: t1531.World): Promise<string[]> {
  return t1531.openAsks(await t1531.events(w)).map(t1531.handleOf);
}

async function twoOpenAndCounted(app: App, w: t1531.World): Promise<{ failures: string[]; item: StatusItem | null; open: string[] }> {
  const seen: { item: StatusItem | null; open: string[] } = { item: null, open: [] };
  const failures = await settled(async () => {
    seen.open = await openAsksNow(w);
    seen.item = await app.item();
    const record = seen.open.length === 2 ? [] : [`the hub's record holds ${seen.open.length} open asks, not two: ${JSON.stringify(seen.open)}`];
    return [...record, ...titleFailures(seen.item, seen.open.length)];
  }, 4 * MIN);
  return { failures, ...seen };
}

async function pictureItem(item: StatusItem, path: string): Promise<void> {
  const [x = 0, y = 0, w = 0, h = 0] = item.frame;
  if (w <= 0 || h <= 0) blocked(`the status item has no frame to picture: ${JSON.stringify(item.frame)}`);
  const shot = await run('/usr/sbin/screencapture', ['-x', `-R${x},${y},${w},${h}`, path]);
  if (shot.code !== 0 || !existsSync(path)) blocked(`screencapture of the status item failed: ${shot.stderr.slice(-300)}`);
}

async function pictureWindow(app: App, path: string): Promise<void> {
  const win = (await app.windows())[0] ?? blocked('deep-app has no window to picture');
  const shot = await run('/usr/sbin/screencapture', ['-x', '-o', `-l${win.id}`, path]);
  if (shot.code !== 0 || !existsSync(path)) blocked(`screencapture of window ${win.id} failed: ${shot.stderr.slice(-300)}`);
}

describe(`AC4 ${ID.shown} Shown to you: the menu bar item with notifications off and two asks open, and the window reopened from it, in light and dark`, () => {
  it(`${ID.shown} with notifications denied and the hub's record holding two open asks, the check run pictures the app's own menu bar item and the window a click on it reopens, in light and dark, and leaves the look to the recorded taste call`, async () => {
    mkdirSync(FOLDER, { recursive: true });
    const w = await notificationsOffWithTwoAsksOpen();
    const bin = await appBinary();
    const files: Record<string, string> = {};
    const failures: string[] = [];
    for (const look of ['light', 'dark'] as const) {
      const app = await App.launch(w.home, bin, { DEEP_APP_NOTIFICATION_SETTING: 'denied', DEEP_APP_APPEARANCE: look });
      try {
        const before = await twoOpenAndCounted(app, w);
        if (before.failures.length || !before.item) { failures.push(`${look}, before the item's picture: ${before.failures.join('; ')}`); continue; }
        const itemName = `menu-bar-item-${look}.png`;
        await pictureItem(before.item, join(FOLDER, itemName));
        files[itemName] = sha256(readFileSync(join(FOLDER, itemName)));
        const closing = await closedWindowFailures(app);
        if (closing.length) { failures.push(`${look}: ${closing.join('; ')}`); continue; }
        const reopened = await doorFailure(app, 'a click on the count', askAt(before.open[0]!));
        if (reopened) { failures.push(`${look}: ${reopened}`); continue; }
        const after = await openAsksNow(w);
        if (after.length !== 2) { failures.push(`${look}, before the window's picture: the hub's record holds ${after.length} open asks, not two: ${JSON.stringify(after)}`); continue; }
        const windowName = `window-from-item-${look}.png`;
        await pictureWindow(app, join(FOLDER, windowName));
        files[windowName] = sha256(readFileSync(join(FOLDER, windowName)));
      } finally {
        await app.stop();
      }
    }
    expect(failures, 'each state is right before its picture is taken').toEqual([]);
    writeFileSync(join(FOLDER, 'run.json'), `${JSON.stringify({ app_sha256: sha256(readFileSync(bin)) }, null, 2)}\n`);
    files['run.json'] = sha256(readFileSync(join(FOLDER, 'run.json')));
    const taste = JSON.parse(readFileSync(TASTE, 'utf8')) as Taste;
    if (!taste.verdict) expect.fail(`INCONCLUSIVE: no taste call is recorded in redraft-ac4/TASTE.json for the pictures in ${FOLDER}; this is not a pass`);
    if (sorted(taste.files ?? {}) !== sorted(files)) expect.fail(`INCONCLUSIVE: redraft-ac4/TASTE.json's call is on other pictures than this run's: it names ${sorted(taste.files ?? {})}, this run wrote ${sorted(files)}; this is not a pass`);
    expect(taste.verdict, `the recorded taste call says they look wrong: ${taste.note ?? ''}`).toBe('looks_right');
  }, 40 * MIN);
});
