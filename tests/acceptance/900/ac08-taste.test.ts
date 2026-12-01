import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { CHANG, EASE_S, SECOND_RESULT, findDoc, keyNamed } from './fixtures.ts';
import {
  AC, DOC, MS, REPO, Script, TIMEOUT, appendedOf, authoredView, binOf, encodeApng, focusOf, inconclusive, pngBytes, prebuild, presented, runScreen, runShow,
  scenario, secondResultCenter, sha256, toPanel, useTemp, type Image, type JsonValue, type Rect,
} from './helpers.ts';

prebuild();
const temp = useTemp();
const D = DOC(8);
const EVIDENCE = join(REPO, 'docs', 'evidence', '900');
const TASTE = join(REPO, 'tests', 'acceptance', '900', 'TASTE.json');
const CRITERION = '#900.76102d4f';
const NAMES = ['find-chang.png', 'results-chang.png', 'card-picked.png', 'type-pick-goto.apng'] as const;
const WINDOW: [number, number] = [1512, 982];
const RECT: Rect = [0, 0, 1512, 945];
const FRAME_MS = 100;

describe(`${AC[8]} the check run's pictures of the find box, its results and the card, and the one taste call on them`, () => {
  it(`${AC[8]} the check run takes the screenshots and the recording from the app at the reference window, and the recorded call on exactly those pictures says they look right; with none the run is INCONCLUSIVE, never PASS`, () => {
    const ev = temp();
    const out = temp();
    const doc = findDoc('taste', { list: true });
    const o = { rect: RECT, window: WINDOW };

    const s = new Script();
    s.present(D, doc);
    const shown = s.scope();
    const tab = s.key('Tab');
    const letters = [...CHANG].map((c) => s.text(c));
    const enter = s.key('Enter');
    s.wait(600);
    const [down, up] = s.click(toPanel(authoredView(RECT), secondResultCenter()));
    const r = runShow(binOf(), scenario(ev, [D], s.calls, o), 'AC8 the check run\'s scenario');
    presented(r[0]!, 'AC8 the find box in the reference window');
    expect(focusOf(r[tab]!, 'AC8 after Tab'), 'AC8 Tab focuses the find box').toBe('q');
    expect(appendedOf(r[enter]!, 'AC8 Enter').map((e) => [e['control'], e['value']]), 'AC8 Enter commits "chang"').toEqual([['q', CHANG]]);
    expect([...appendedOf(r[down]!, 'AC8 the press'), ...appendedOf(r[up]!, 'AC8 the release')].map((e) => [e['control'], e['value']]), `AC8 the click picks ${SECOND_RESULT}`)
      .toEqual([['pick', { set: 0, key: [keyNamed(SECOND_RESULT), 0] }]]);

    const screen = (last: number, afterMs: number, scale: number, name: string): Image => {
      const prefix = s.calls.slice(0, last + 1);
      const t = Number(prefix[prefix.length - 1]!['at']) + afterMs * MS;
      return runScreen(binOf(), scenario(ev, [D], prefix, o), join(out, name), t, scale, `AC8 the window: ${name}`);
    };
    const settle = 300;
    const shots = {
      find: screen(letters.at(-1)!, settle, 2, 'find.png'),
      results: screen(enter, settle + 300, 2, 'results.png'),
      card: screen(up, EASE_S * 1000 + settle, 2, 'card.png'),
    };
    for (const [k, im] of Object.entries(shots)) expect([im.width, im.height], `AC8 the ${k} screenshot is the reference window at 2×`).toEqual([WINDOW[0] * 2, WINDOW[1] * 2]);
    const frames = [
      ...[shown, tab, ...letters, enter].map((i, k) => screen(i, FRAME_MS / 2, 1, `frame-${k}.png`)),
      ...Array.from({ length: (EASE_S * 1000) / FRAME_MS + 1 }, (_, k) => screen(up, k * FRAME_MS, 1, `goto-${k}.png`)),
    ];
    const files: Record<string, Buffer> = {
      'find-chang.png': pngBytes(shots.find),
      'results-chang.png': pngBytes(shots.results),
      'card-picked.png': pngBytes(shots.card),
      'type-pick-goto.apng': encodeApng(frames, 1000 / FRAME_MS),
    };
    const hashes = Object.fromEntries(NAMES.map((n) => [n, sha256(files[n]!)]));
    mkdirSync(EVIDENCE, { recursive: true });
    for (const n of NAMES) {
      const path = join(EVIDENCE, n);
      if (!existsSync(path) || sha256(readFileSync(path)) !== hashes[n]) writeFileSync(path, files[n]!);
    }
    const listed = NAMES.map((n) => `  docs/evidence/900/${n}  ${hashes[n]}`).join('\n');
    console.log(`${AC[8]}: the check run's pictures:\n${listed}`);

    if (!existsSync(TASTE)) inconclusive(`no taste call is recorded: attach these to the PR, show them to the owner\n${listed}\nand record the answer in tests/acceptance/900/TASTE.json (README: The taste call)`);
    let parsed: JsonValue;
    try { parsed = JSON.parse(readFileSync(TASTE, 'utf8')) as JsonValue; } catch (e) { return expect.fail(`TASTE.json is not JSON: ${(e as Error).message}`); }
    expect(typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed), 'TASTE.json is an object').toBe(true);
    const call = parsed as Record<string, JsonValue>;
    expect(call['issue'], 'TASTE.json: issue').toBe(900);
    expect(call['criterion'], 'TASTE.json: criterion').toBe(CRITERION);
    expect(['looks_right', 'looks_wrong'], 'TASTE.json: verdict').toContain(call['verdict']);
    expect(typeof call['who'] === 'string' && call['who'].trim() !== '', 'TASTE.json: who made the call').toBe(true);
    expect(typeof call['when'] === 'string' && /^\d{4}-\d\d-\d\dT/.test(call['when']) && !Number.isNaN(Date.parse(call['when'])), 'TASTE.json: when, an ISO 8601 time').toBe(true);
    const recorded = (call['screenshots'] ?? {}) as Record<string, JsonValue>;
    expect(Object.keys(recorded).sort(), 'TASTE.json: screenshots names the four files').toEqual([...NAMES].sort());
    const other = NAMES.filter((n) => recorded[n] !== hashes[n]);
    if (other.length) inconclusive(`the recorded call (${String(call['who'])}, ${String(call['when'])}) was made on other pictures: ${other.join(', ')} differ from this run's; this run's are written for a new call`);
    if (call['verdict'] === 'looks_wrong') expect.fail(`the taste call (${String(call['who'])}, ${String(call['when'])}) says they don't look right${typeof call['note'] === 'string' ? `: ${call['note']}` : ''}`);
    console.log(`${AC[8]}: taste call recorded by ${String(call['who'])} at ${String(call['when'])}: looks right`);
  }, TIMEOUT);
});
