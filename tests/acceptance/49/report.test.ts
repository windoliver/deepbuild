import { copyFileSync, readFileSync, rmSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { openOffline, shownIn } from './browser.ts';
import { AC2, AC3, AC5, CLI, changeWith, commitOf, deep, homeNamed, removeTemps, sha256, tempDir, USER, withHome, writeChange } from './helpers.ts';
import { decodePng, textsOf, type Image } from './png.ts';
import { commentBody, highlightCopy, writeReport } from './subject.ts';

afterAll(removeTemps);
const fromBase64 = (b64: string | null): Buffer => Buffer.from(b64 ?? '', 'base64');
const framePixelsDiffering = (copy: Image, frame: Image): number => {
  let n = 0;
  for (let y = 0; y < frame.height; y++) for (let x = 0; x < frame.width; x++) {
    const a = (y * copy.width + x) * 4, b = (y * frame.width + x) * 4;
    if (copy.data[a] !== frame.data[b] || copy.data[a + 1] !== frame.data[b + 1] || copy.data[a + 2] !== frame.data[b + 2] || copy.data[a + 3] !== frame.data[b + 3]) n++;
  }
  return n;
};
const pixel = (img: Image, x: number, y: number): string => Array.from(img.data.subarray((y * img.width + x) * 4, (y * img.width + x) * 4 + 4)).join(',');
function stripMarksAt(copy: Image, frame: Image, box: { x: number; y: number; width: number; height: number }): number {
  const right = copy.width > frame.width;
  const background = pixel(copy, copy.width - 1, copy.height - 1);
  let marks = 0;
  if (right) { for (let y = box.y; y < box.y + box.height; y++) for (let x = frame.width; x < copy.width; x++) if (pixel(copy, x, y) !== background) marks++; }
  else for (let x = box.x; x < box.x + box.width; x++) for (let y = frame.height; y < copy.height; y++) if (pixel(copy, x, y) !== background) marks++;
  return marks;
}
const inPath = new RegExp(`[/\\\\]${USER}(?![\\w-])|(?<![\\w-])${USER}[/\\\\]`);
const decodedTexts = (html: string): string[] => [...html.matchAll(/data:text\/[\w.+-]+(?:;charset=[\w-]+)?;base64,([A-Za-z0-9+/=]+)/g)].map((m) => Buffer.from(m[1]!, 'base64').toString('utf8'));

describe(`${AC2} The report opens offline with all its evidence`, () => {
  it(`${AC2} the report file alone, moved away from its evidence, opens with networking off and shows every screenshot, the video and the log, reaching nothing outside itself`, async () => {
    const home = homeNamed();
    const { change, screenshots, logText, evidenceDir } = changeWith({ home, commit: commitOf('offline'), verdict: 'FAIL' });
    const written = join(tempDir(), 'report.html');
    await withHome(home.home, () => writeReport(change, { out: written }));
    const moved = join(tempDir(), 'report.html');
    copyFileSync(written, moved);
    rmSync(written);
    rmSync(evidenceDir, { recursive: true, force: true });
    const opened = await openOffline(moved);
    try {
      const shown = await shownIn(opened.page);
      expect(shown.images.filter((i) => !i.loaded).map((i) => i.src.slice(0, 120)), 'images that didn\'t load').toEqual([]);
      const imageHashes = new Set(shown.images.map((i) => sha256(fromBase64(i.bytes))));
      expect(screenshots.map((png, i) => (imageHashes.has(sha256(png)) ? null : `screenshot ${i + 1}`)).filter(Boolean), 'screenshots the report doesn\'t show byte for byte').toEqual([]);
      const video = change.evidence.find((e) => e.kind === 'video')!;
      const videos = shown.videos.filter((v) => sha256(fromBase64(v.bytes)) === video.sha256);
      expect(videos.map((v) => ({ playable: v.readyState >= 2, error: v.error })), 'the journey\'s video, playable').toEqual([{ playable: true, error: null }]);
      expect(shown.text, 'the log').toContain(logText.split(' from ')[0]);
      expect(opened.requests.filter((url) => !url.startsWith('data:') && !url.startsWith('blob:') && url !== `file://${moved}`), 'requests that left the report').toEqual([]);
    } finally { await opened.close(); }
  }, 120_000);
});

describe(`${AC3} A highlight never covers the app's pixels, and it links to its original by hash`, () => {
  const boxes = [{ x: 40, y: 60, width: 120, height: 30 }, { x: 180, y: 140, width: 90, height: 24 }];

  it(`${AC3} the highlight copy holds the frame pixel for pixel, marks each box only in a strip outside it, and names the original's sha256`, () => {
    const home = homeNamed();
    const original = changeWith({ home, commit: commitOf('highlight'), screens: 1 }).screenshots[0]!;
    const frame = decodePng(original);
    const bytes = highlightCopy(original, boxes);
    const copy = decodePng(bytes);
    expect(copy.width >= frame.width && copy.height >= frame.height && (copy.width > frame.width || copy.height > frame.height), `a copy ${copy.width}×${copy.height} with a strip beside the ${frame.width}×${frame.height} frame`).toBe(true);
    expect(framePixelsDiffering(copy, frame), 'the frame\'s pixels that differ from the original').toBe(0);
    expect(boxes.map((b) => stripMarksAt(copy, frame, b) > 0), 'each box is marked in the strip').toEqual([true, true]);
    expect(textsOf(bytes)['deepbuild-original'], 'the copy names its original by hash').toBe(sha256(original));
  });

  it(`${AC3} deep report's highlights each link to an original the report holds, by its sha256, and keep its pixels`, async () => {
    const home = homeNamed();
    const { change, screenshots } = changeWith({ home, commit: commitOf('report-highlight'), verdict: 'FAIL' });
    const out = join(tempDir(), 'report.html');
    await withHome(home.home, () => writeReport(change, { out, highlight: true }));
    const opened = await openOffline(out);
    try {
      const shown = await shownIn(opened.page);
      const byHash = new Map(shown.images.map((i) => [sha256(fromBase64(i.bytes)), fromBase64(i.bytes)]));
      const highlights = shown.images.filter((i) => i.original);
      expect(highlights.length, 'one highlight for each check that looked at a screenshot').toBe(change.checks.filter((c) => c.screenshot && c.box).length);
      for (const h of highlights) {
        expect(byHash.has(h.original!) && screenshots.some((png) => sha256(png) === h.original), `the highlight's original ${h.original} is one of the run's screenshots, in the report`).toBe(true);
        expect(framePixelsDiffering(decodePng(fromBase64(h.bytes)), decodePng(byHash.get(h.original!)!)), 'the highlight\'s frame pixels that differ from its original').toBe(0);
      }
    } finally { await opened.close(); }
  }, 120_000);
});

describe(`${AC5} deep report shows your home folder as ~, and no report or comment contains your user name in a path`, () => {
  it(`${AC5} deep report run in a home under ${USER} prints the file it wrote with ~, and the report shows ~/shop and holds no path with ${USER}`, async () => {
    const home = homeNamed();
    const { change } = changeWith({ home, commit: commitOf('home'), verdict: 'FAIL' });
    const input = writeChange(tempDir(), change);
    const ran = await deep(CLI, ['report', '--change', input], home.home);
    expect(ran.code, `deep report exits 0: ${ran.stderr.slice(0, 600)}`).toBe(0);
    const said = `${ran.stdout}${ran.stderr}`;
    expect(said.includes(home.home) || inPath.test(said), `what deep report printed: ${said.slice(0, 400)}`).toBe(false);
    const printed = /(~\/\S+\.html)/.exec(ran.stdout)?.[1];
    expect(printed, 'deep report prints the file it wrote, under ~').toBeDefined();
    const html = readFileSync(join(home.home, printed!.slice(2)), 'utf8');
    for (const text of [html, ...decodedTexts(html)]) {
      expect(text.includes(home.home) || inPath.test(text), 'the report holds a path naming the user').toBe(false);
    }
    expect(html, 'the report shows the worktree as ~/shop').toContain('~/shop');
  }, 120_000);

  it(`${AC5} the report writeReport writes and the comment commentBody builds hold no path with ${USER}`, async () => {
    const home = homeNamed();
    const { change } = changeWith({ home, commit: commitOf('home-lib'), verdict: 'FAIL', message: `expected 90 in ${home.work}/src/total.ts` });
    const out = join(tempDir(), 'report.html');
    const [, body] = await withHome(home.home, async () => [await writeReport(change, { out }), commentBody(change)] as const);
    const html = readFileSync(out, 'utf8');
    const named: [string, string][] = [['the report', html], ...decodedTexts(html).map((t): [string, string] => ['text the report embeds', t]), ['the comment', body]];
    const found = named.filter(([, text]) => text.includes(home.home) || inPath.test(text)).map(([what]) => what);
    expect(found, 'what holds a path naming the user').toEqual([]);
    expect(statSync(out).size, 'the report was written').toBeGreaterThan(0);
  });
});
