import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  BLOCKS, BLOCK_IDS, FRAME, LINE_ACROSS, MS, REFERENCE_PANEL, REFERENCE_PANEL_SIZE, REFERENCE_WINDOW, REPO, Script, apng, bookDocument, decodePng, docId, fixtureHolds, focusOf, frameOfTexel, freshFolder,
  inconclusive, lensRow, none, obj, openedFailures, presentedWithNoError, requireGpu, runShow, scenario, screenOf, sha256, useBins, useFolder,
  type JsonObject, type JsonValue, type Pt,
} from './helpers.ts';

const ID = 'AC7 #1184.f85491e7';
const CRITERION = '#1184.f85491e7';
const bin = useBins(['deep-show']);
const folder = useFolder();
const HERE = dirname(fileURLToPath(import.meta.url));
const SHOTS = join(REPO, 'target', 'acceptance', '1184');
const TASTE = join(HERE, 'TASTE.json');
const NAMES = ['lens-over-paragraph.png', 'lens-over-equation.png', 'lens-over-question.png', 'card-reached-by-tab.png', 'pointer-down-the-page.apng'] as const;
type Name = (typeof NAMES)[number];
const DOC = docId(71);
const PRESSES_TO_ENTER = 2;
const RECORDED = 12;
const inTheWindow = (texel: Pt): Pt => frameOfTexel(texel, REFERENCE_PANEL_SIZE);
const POINTED: { name: Name; block: (typeof BLOCKS)[number] }[] = [
  { name: 'lens-over-paragraph.png', block: BLOCKS[1]! },
  { name: 'lens-over-equation.png', block: BLOCKS[4]! },
  { name: 'lens-over-question.png', block: BLOCKS[5]! },
];
const downThePage = (k: number): Pt => {
  const share = k / (RECORDED - 1);
  return inTheWindow([LINE_ACROSS.from[0] + (LINE_ACROSS.to[0] - LINE_ACROSS.from[0]) * share, LINE_ACROSS.from[1] + (LINE_ACROSS.to[1] - LINE_ACROSS.from[1]) * share]);
};
const book = (): JsonObject => bookDocument({ id: 'book-lens', reading: 'lens' });
const staged = (evidence: string, s: Script): JsonObject => scenario({ evidence, shown: [DOC], calls: s.calls, rect: REFERENCE_PANEL, window: REFERENCE_WINDOW });

describe(`${ID} the check run's pictures of the lens on the open book, and the one taste call on them`, () => {
  it(`${ID} the check run takes the four screenshots and the recording from the app at the reference window, and the call recorded on exactly those pictures says they look right; with none the run is INCONCLUSIVE, never PASS`, () => {
    requireGpu();
    fixtureHolds();
    expect(REFERENCE_PANEL_SIZE[0] * FRAME[1], 'the fixture: the panel in the reference window has the view\'s 16:9 shape, so the view fills it').toBe(REFERENCE_PANEL_SIZE[1] * FRAME[0]);
    const others = readdirSync(HERE).filter((f) => f.endsWith('.ts') && f !== 'ac7-taste.test.ts' && f !== 'helpers.ts');
    const readers = others.filter((f) => { const source = readFileSync(join(HERE, f), 'utf8'); return source.includes('TASTE.json') || source.includes('screenOf'); });
    expect(readers, 'no other file of this suite draws the app\'s window or reads the taste call').toEqual([]);

    const evidence = freshFolder(folder(), 'evidence');
    const out = freshFolder(folder(), 'window');
    const s = new Script();
    const shown = s.present(DOC, book());
    const views = POINTED.map(({ block }) => { s.move(inTheWindow(block.centre)); return s.viewOnTheFirstFrameAfter(); });
    s.move([24, 24]);
    const tabbed = Array.from({ length: PRESSES_TO_ENTER }, () => { s.key('Tab'); return s.scope(); });
    const replies = runShow(bin('deep-show'), staged(evidence, s), 'the open book in the reference window, pointed at and tabbed through');
    presentedWithNoError(replies[shown], 'the page with reading: lens in the reference window');
    none(POINTED.flatMap(({ block }, k) => openedFailures(lensRow(obj(replies[views[k]!], `the view with the pointer over ${block.kind}`)), block.id, null, `the pointer over ${block.kind} in the reference window`)),
      'what the three pointed screenshots show, by the views\' rows');
    const foci = tabbed.map((i, k) => focusOf(replies[i], `the scope after Tab ${k + 1}`));
    const tabs = foci.indexOf(BLOCK_IDS[0]!) + 1;
    expect(tabs, `Tab reaches the page's first block within ${PRESSES_TO_ENTER} presses; the focus after each: ${JSON.stringify(foci)}`).toBeGreaterThan(0);

    const window = (name: string, scale: number, act: (script: Script) => void): Buffer => {
      const script = new Script();
      script.present(DOC, book());
      act(script);
      const bytes = screenOf(bin('deep-show'), staged(evidence, script), join(out, name), script.time + 300 * MS, scale, `the window: ${name}`);
      const picture = decodePng(bytes);
      expect([picture.width, picture.height], `${name} is the reference window at ${scale}x`).toEqual([REFERENCE_WINDOW[0] * scale, REFERENCE_WINDOW[1] * scale]);
      return bytes;
    };
    const files = {} as Record<Name, Buffer>;
    for (const { name, block } of POINTED) files[name] = window(name, 2, (script) => { script.move(inTheWindow(block.centre)); });
    files['card-reached-by-tab.png'] = window('card-reached-by-tab.png', 2, (script) => { for (let k = 0; k < tabs; k++) script.key('Tab'); });
    const frames = Array.from({ length: RECORDED }, (_, k) => window(`down-the-page-${String(k).padStart(2, '0')}.png`, 1, (script) => { script.move(downThePage(k)); }));
    files['pointer-down-the-page.apng'] = apng(frames, 4, 'the recording of the pointer moving down the page');
    expect(new Set(POINTED.map(({ name }) => sha256(files[name]))).size, 'the three pointed screenshots are three pictures').toBe(POINTED.length);
    expect(new Set(frames.map((f) => sha256(f))).size, 'the recording\'s frames change as the pointer moves down the page').toBeGreaterThan(RECORDED / 2);

    mkdirSync(SHOTS, { recursive: true });
    for (const name of NAMES) writeFileSync(join(SHOTS, name), files[name]);
    const hashes = Object.fromEntries(NAMES.map((name) => [name, sha256(files[name])])) as Record<Name, string>;
    const listed = NAMES.map((name) => `  ${join('target', 'acceptance', '1184', name)}  ${hashes[name]}`).join('\n');
    console.log(`${CRITERION}: pictures taken in this run from the app at the reference window:\n${listed}`);

    if (!existsSync(TASTE)) inconclusive(`no taste call is recorded: attach these to the PR, show them in the session\n${listed}\nand record the call in tests/acceptance/1184/TASTE.json (README: The taste call)`);
    let parsed: JsonValue;
    try { parsed = JSON.parse(readFileSync(TASTE, 'utf8')) as JsonValue; } catch (e) { return expect.fail(`TASTE.json is not JSON: ${(e as Error).message}`); }
    const call = obj(parsed, 'TASTE.json');
    expect(call['issue'], 'TASTE.json: issue').toBe(1184);
    expect(call['criterion'], 'TASTE.json: criterion').toBe(CRITERION);
    expect(['looks_right', 'looks_wrong'], 'TASTE.json: verdict').toContain(call['verdict']);
    const who = call['who'];
    expect(typeof who === 'string' && who.trim() !== '', 'TASTE.json: who made the call').toBe(true);
    const when = call['when'];
    expect(typeof when === 'string' && /^\d{4}-\d\d-\d\dT\d\d:\d\d(:\d\d)?(\.\d+)?(Z|[+-]\d\d:\d\d)$/.test(when) && !Number.isNaN(Date.parse(when)), `TASTE.json: when, an ISO 8601 time, got ${JSON.stringify(when)}`).toBe(true);
    const maker = obj(call['maker'], 'TASTE.json: maker');
    expect(Object.keys(maker).length === 1 && ('person' in maker || 'agent' in maker), `TASTE.json: maker, a person or an agent, got ${JSON.stringify(maker)}`).toBe(true);
    const recorded = obj(call['screenshots'], 'TASTE.json: screenshots, by name');
    expect(Object.keys(recorded).sort(), 'TASTE.json names the four screenshots and the recording').toEqual([...NAMES].sort());
    const other = NAMES.filter((name) => recorded[name] !== hashes[name]);
    if (other.length) inconclusive(`the recorded call (${String(who)}, ${String(when)}) was made on other pictures than this run's: ${other.map((name) => `${name} recorded ${JSON.stringify(recorded[name])}, taken ${hashes[name]}`).join('; ')}`);
    if (call['verdict'] === 'looks_wrong') expect.fail(`the taste call (${String(who)}, ${String(when)}) says these don't look right${typeof call['note'] === 'string' ? `: ${call['note']}` : ''}`);
    console.log(`${CRITERION}: taste call recorded by ${String(who)} at ${String(when)} on these pictures: looks right`);
  });
});
