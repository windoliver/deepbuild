import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import {
  App, asksOpen, blocked, cleanup, finishWorld, ID, inconclusive, MINUTE, realWindowAccess, screensDir, SECOND, sha256, sidebarOf, sidebarOnceItHoldsTheWorld, sleep, SUITE, world, type World,
} from './helpers.ts';

interface Taste { verdict?: string | null; who?: string | null; when?: string | null; files?: Record<string, string>; note?: string }
const sorted = (files: Record<string, string>): string => JSON.stringify(Object.fromEntries(Object.entries(files).sort()));
const worlds: World[] = [];
afterAll(async () => {
  for (const w of worlds.splice(0)) await finishWorld(w);
  await cleanup();
}, 5 * MINUTE);

describe(`#5213 AC2 ${ID.shown}`, () => {
  it(`${ID.shown} Shown to you: the real app's sidebar with five asks open at the reference window, judged only by the recorded taste call`, async () => {
    await realWindowAccess(true);
    const dir = screensDir();
    const files: Record<string, string> = {};
    const w = await world(asksOpen(5));
    worlds.push(w);
    const app = await App.launch(w, { theme: 'light' });
    try {
      await sidebarOnceItHoldsTheWorld(app, w);
      await sleep(20 * SECOND);
      const s = await sidebarOf(app);
      const shown = Object.values(w.asks).filter((a) => s.rows.some((r) => r.id === a.handle));
      if (shown.length !== 5 || !s.label) blocked(`the sidebar to picture doesn't hold five asks and the project label: it draws ${shown.length} of the five, label ${s.label ? 'present' : 'missing'}`);
      files['sidebar-five-asks.png'] = await app.capture(join(dir, 'sidebar-five-asks.png'));
    } finally {
      await app.stop();
    }
    writeFileSync(join(dir, 'run.json'), `${JSON.stringify({ issue: 5213, files: Object.keys(files).sort() }, null, 2)}\n`);
    files['run.json'] = sha256(readFileSync(join(dir, 'run.json')));
    const taste = JSON.parse(readFileSync(join(SUITE, 'TASTE.json'), 'utf8')) as Taste;
    if (!taste.verdict) inconclusive(`no taste call is recorded in TASTE.json for the pictures in ${dir}`);
    if (sorted(taste.files ?? {}) !== sorted(files)) inconclusive(`TASTE.json's call is on other pictures than this run's: it names ${sorted(taste.files ?? {})}, this run wrote ${sorted(files)}`);
    if (taste.verdict !== 'looks_right' && taste.verdict !== 'looks_wrong') blocked(`TASTE.json's verdict is ${JSON.stringify(taste.verdict)}, not looks_right or looks_wrong`);
    expect(taste.verdict, `the recorded taste call says it looks wrong: ${taste.note ?? ''}`).toBe('looks_right');
  }, 120 * MINUTE);
});
