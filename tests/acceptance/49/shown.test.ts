import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { openOffline, shownIn } from './browser.ts';
import { AC8, changeWith, commitOf, homeNamed, removeTemps, REPO, sha256, tempDir, withHome } from './helpers.ts';
import { writeReport } from './subject.ts';

afterAll(removeTemps);
interface Taste { verdict?: string | null; who?: string | null; when?: string | null; files?: Record<string, string> }

describe(`${AC8} Shown to you: a deep report opened offline with its screenshots and video, and a highlight strip beside a frame, one taste call`, () => {
  it(`${AC8} the check run opens the report file offline in a browser, saves the pictures, and is judged only by the recorded taste call`, async (ctx) => {
    const dir = process.env.DEEPBUILD_49_SHOTS ?? join(tempDir(), 'shots');
    mkdirSync(dir, { recursive: true });
    const home = homeNamed();
    const { change } = changeWith({ home, commit: commitOf('shown'), verdict: 'FAIL' });
    const out = join(dir, 'report.html');
    await withHome(home.home, () => writeReport(change, { out, highlight: true }));
    const opened = await openOffline(out);
    const files: Record<string, string> = {};
    try {
      const shown = await shownIn(opened.page);
      expect(shown.images.some((i) => i.original), 'the report holds a highlight to picture').toBe(true);
      await opened.page.screenshot({ path: join(dir, 'report.png'), fullPage: true });
      await opened.page.locator('video').first().scrollIntoViewIfNeeded();
      await opened.page.screenshot({ path: join(dir, 'video.png') });
      const highlight = opened.page.locator('img[data-original]').first();
      await highlight.scrollIntoViewIfNeeded();
      await highlight.screenshot({ path: join(dir, 'highlight.png') });
    } finally { await opened.close(); }
    for (const name of ['report.html', 'report.png', 'video.png', 'highlight.png']) files[name] = sha256(readFileSync(join(dir, name)));
    writeFileSync(join(dir, 'run.json'), `${JSON.stringify({ files }, null, 2)}\n`);
    console.log(`${AC8} pictures in ${dir}: ${Object.keys(files).join(', ')}`);
    const taste = JSON.parse(readFileSync(join(REPO, 'tests/acceptance/49/TASTE.json'), 'utf8')) as Taste;
    const sorted = (f: Record<string, string>) => JSON.stringify(Object.fromEntries(Object.entries(f).sort()));
    if (!taste.verdict || !taste.who || !taste.when || sorted(taste.files ?? {}) !== sorted(files)) ctx.skip(`INCONCLUSIVE: no taste call recorded in TASTE.json on these files (${dir})`);
    expect(taste.verdict, 'the recorded taste call').toBe('looks_right');
  }, 120_000);
});
