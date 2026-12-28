import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { CLIPS, TAGS, sheetJson, sheetPng } from './fixtures.ts';
import {
  AC, TASTE, TIMEOUT, apngOf, done, importRun, isObj, jsonOutput, must, openWorld, outputsOf, pngBytes, raster, sha256, show, shownDir, sideBySide, stored, tempDir,
  type Line, type World,
} from './helpers.ts';

let w: World | string;
beforeAll(async () => { w = await openWorld('sprites'); }, TIMEOUT);

const FLICKS_PER_MS = 705_600;
const RECORDING_FPS = 25;
const midFrames = (tag: string): number[] => {
  let start = 0;
  return CLIPS[tag]!.map(({ ms }) => { const t = (start + ms / 2) * FLICKS_PER_MS; start += ms; return t; });
};
function clipAlone(fragment: Line, tag: string): Line | string {
  const items = isObj(fragment['items']) ? (fragment['items'] as Line) : {};
  const named = Object.entries(items).filter(([, i]) => isObj(i) && i['name'] === tag);
  if (named.length !== 1) return `the fragment holds ${named.length} items named ${tag}, not one: ${show(Object.values(items).map((i) => (isObj(i) ? i['name'] : i)))}`;
  return { ...fragment, items: Object.fromEntries(named) };
}

describe(`${AC[3]} Shown to you: screenshots of the imported walk flipbook with its trim offsets, and the idle and hit clips, taken by the check run from the canvas's own frames, with a recording of the walk flipbook, are attached to the PR and shown to you in the session. Whether they look right is one taste call, recorded; without it the run stays INCONCLUSIVE, never PASS, and no criterion above reads a picture to judge it`, () => {
  it('the check run draws the walk, idle and hit clips frame by frame and a recording of the walk from the canvas\'s own frames, and the recorded taste call on exactly those says they look right; with none the run is INCONCLUSIVE, never PASS', async () => {
    const world = must(w, 'a hub with the import kind\'s sprites tool');
    const o = await importRun(world, { from: 'sprites' }, [{ name: 'file', file: 'sheet.json', bytes: sheetJson() }, { name: 'image', file: 'sheet.png', bytes: sheetPng() }]);
    expect(done(o), `the sheet imports: ${o.text.slice(0, 900)}`).toBe(true);
    const fragment = must(jsonOutput(world, o, 'fragment'), 'the fragment output');
    const dir = tempDir();
    const store = join(dir, 'store');
    mkdirSync(store);
    for (const sha of Object.values(outputsOf(o))) { const bytes = stored(world, sha); if (bytes) writeFileSync(join(store, sha), bytes); }
    const out = shownDir();
    const shots: Record<string, string> = {};
    for (const tag of TAGS) {
      const doc = must(clipAlone(fragment, tag), `the ${tag} clip's set`);
      const strip = pngBytes(sideBySide(raster(dir, doc, midFrames(tag), store, `the ${tag} clip`)));
      shots[tag] = sha256(strip);
      writeFileSync(join(out, `${tag}-${shots[tag]}.png`), strip);
    }
    const loop = CLIPS['walk']!.reduce((n, f) => n + f.ms, 0);
    const times = Array.from({ length: (2 * loop * RECORDING_FPS) / 1000 }, (_, k) => (k * 1000 * FLICKS_PER_MS) / RECORDING_FPS);
    const recording = apngOf(raster(dir, must(clipAlone(fragment, 'walk'), 'the walk clip\'s set'), times, store, 'the walk recording'), RECORDING_FPS);
    const recorded = sha256(recording);
    writeFileSync(join(out, `walk-${recorded}.apng`), recording);
    const listed = [...TAGS.map((t) => `${t}-${shots[t]}.png`), `walk-${recorded}.apng`].map((n) => `  ${join(out, n)}`).join('\n');
    console.log(`${AC[3]}: the check run's screenshots and recording, from the canvas's own frames:\n${listed}`);
    const screenshots = TAGS.map((t) => shots[t]!).sort();
    const ask = `attach these to the PR (node scripts/evidence-media.mjs push 516 <file>…), show them in the session, and record the call in docs/evidence/516/taste.json (README: The taste call):\n${listed}`;
    if (!existsSync(TASTE)) expect.fail(`INCONCLUSIVE: no taste call is recorded; ${ask}`);
    const call = JSON.parse(readFileSync(TASTE, 'utf8')) as Line;
    const same = (a: unknown, b: string[]): boolean => Array.isArray(a) && JSON.stringify([...a].map(String).sort()) === JSON.stringify(b);
    if (call['criterion'] !== AC[3].split(' ')[1] || !same(call['screenshots'], screenshots) || !same(call['recordings'], [recorded])) {
      expect.fail(`INCONCLUSIVE: docs/evidence/516/taste.json isn't a call on these files (screenshots ${screenshots.join(', ')}; recording ${recorded}); ${ask}`);
    }
    expect(call['call'], `the recorded taste call: ${show(call, 800)}`).toBe('looks_right');
  }, TIMEOUT);
});
