import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { App, appBinary, askAt, blocked, CHOICE_ASK, closedWindowFailures, doorFailure, ID, MIN, plantedEnv, realWorld, run, SCREENS, settled, sha256, SUITE, TASTE_ASK, titleFailures, useCleanup } from './helpers.ts';

useCleanup();
interface Taste { verdict?: string | null; files?: Record<string, string>; note?: string }
const sorted = (files: Record<string, string>): string => JSON.stringify(Object.fromEntries(Object.entries(files).sort()));

async function pictureRegion(frame: number[], path: string): Promise<void> {
  const [x = 0, y = 0, w = 0, h = 0] = frame;
  const shot = await run('/usr/sbin/screencapture', ['-x', `-R${x - 8},${y},${w + 16},${h}`, path]);
  if (shot.code !== 0 || !existsSync(path)) blocked(`screencapture of the menu bar item failed: ${shot.stderr.slice(-300)}`);
}
async function pictureWindow(app: App, path: string): Promise<void> {
  const win = (await app.windows())[0] ?? blocked('deep-app has no window to picture');
  const shot = await run('/usr/sbin/screencapture', ['-x', '-o', `-l${win.id}`, path]);
  if (shot.code !== 0 || !existsSync(path)) blocked(`screencapture of window ${win.id} failed: ${shot.stderr.slice(-300)}`);
}

describe(`AC4 ${ID.shown} Shown to you: the menu bar item with notifications off and two asks open, and the window reopened from it, in light and dark`, () => {
  it(`${ID.shown} the check run pictures the real app's menu bar item and the window it reopens, in light and dark, each state read first, and leaves the look to the recorded taste call`, async () => {
    mkdirSync(SCREENS, { recursive: true });
    const real = await realWorld([TASTE_ASK, CHOICE_ASK]);
    const bin = await appBinary();
    const first = askAt(real.asks[0]!.handle);
    const files: Record<string, string> = {};
    const failures: string[] = [];
    for (const look of ['light', 'dark'] as const) {
      const app = await App.launch(real.world.home, bin, plantedEnv(null, 'denied', { DEEP_APP_APPEARANCE: look }));
      try {
        const title = await settled(async () => titleFailures(await app.item(), 2), 30_000);
        const item = await app.item();
        if (title.length || !item) { failures.push(`${look}: ${title.join('; ')}`); continue; }
        const itemName = `menu-bar-item-${look}.png`;
        await pictureRegion(item.frame, join(SCREENS, itemName));
        files[itemName] = sha256(readFileSync(join(SCREENS, itemName)));
        const closing = await closedWindowFailures(app);
        if (closing.length) { failures.push(`${look}: ${closing.join('; ')}`); continue; }
        const reopened = await doorFailure(app, 'a click on the count', first);
        if (reopened) { failures.push(`${look}: ${reopened}`); continue; }
        const windowName = `window-from-item-${look}.png`;
        await pictureWindow(app, join(SCREENS, windowName));
        files[windowName] = sha256(readFileSync(join(SCREENS, windowName)));
      } finally {
        await app.stop();
      }
    }
    expect(failures, 'each state is right before its picture is taken').toEqual([]);
    writeFileSync(join(SCREENS, 'run.json'), `${JSON.stringify({ app_sha256: sha256(readFileSync(bin)) }, null, 2)}\n`);
    files['run.json'] = sha256(readFileSync(join(SCREENS, 'run.json')));
    const taste = JSON.parse(readFileSync(join(SUITE, 'TASTE.json'), 'utf8')) as Taste;
    if (!taste.verdict) expect.fail(`INCONCLUSIVE: no taste call is recorded in TASTE.json for the pictures in ${SCREENS}; this is not a pass`);
    if (sorted(taste.files ?? {}) !== sorted(files)) expect.fail(`INCONCLUSIVE: TASTE.json's call is on other pictures than this run's: it names ${sorted(taste.files ?? {})}, this run wrote ${sorted(files)}; this is not a pass`);
    expect(taste.verdict, `the recorded taste call says they look wrong: ${taste.note ?? ''}`).toBe('looks_right');
  }, 30 * MIN);
});
