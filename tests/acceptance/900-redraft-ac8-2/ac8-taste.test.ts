import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  MS, REPO, Script, TIMEOUT, appendedOf, binOf, encodeApng, entriesText, focusOf, inconclusive, pngBytes, prebuild, presented,
  runScreen, runShow, scenario, scopeView, sha256, stateOf, toPanel, useTemp, viewOf, type Image, type JsonObject, type JsonValue,
  type Rect,
} from '../542/helpers.ts';
import { CAMERA_TARGET, FIND, PICKED, PLACE, TYPED, findPiece, pointOnResult } from './fixtures.ts';

prebuild('deep-show');
const temp = useTemp();

const AC8 = 'AC8 #900.76102d4f';
const CRITERION = '#900.76102d4f';
const D = `01JB900D${'8'.padStart(18, '0')}`;
const SHOWN = join('docs', 'evidence', '900-redraft-ac8-2');
const TASTE = join('tests', 'acceptance', '900-redraft-ac8-2', 'TASTE.json');
const NAMES = ['find-chang.png', 'card-picked.png', 'type-pick-goto.apng'] as const;
const WINDOW: [number, number] = [1512, 982];
const RECT: Rect = [0, 0, 1512, 982];
const SETTLE_MS = 500;
const EASE_MS = 400;
const AFTER_EASE_MS = 500;
const FRAMES_PER_SECOND = 10;

const at = (call: JsonObject): number => Number(call['at']);
const pickText = (value: JsonValue | undefined): string => JSON.stringify(value);

function recordedCall(): Record<string, JsonValue> | null {
  if (!existsSync(join(REPO, TASTE))) return null;
  let parsed: JsonValue;
  try { parsed = JSON.parse(readFileSync(join(REPO, TASTE), 'utf8')) as JsonValue; } catch (e) { return expect.fail(`${TASTE} is not JSON: ${(e as Error).message}`); }
  expect(typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed), `${TASTE} is an object`).toBe(true);
  const call = parsed as Record<string, JsonValue>;
  expect(call['issue'], `${TASTE}: issue`).toBe(900);
  expect(call['criterion'], `${TASTE}: criterion`).toBe(CRITERION);
  expect(['looks_right', 'looks_wrong'], `${TASTE}: verdict`).toContain(call['verdict']);
  expect(typeof call['who'] === 'string' && call['who'].trim() !== '', `${TASTE}: who made the call`).toBe(true);
  expect(typeof call['when'] === 'string' && /^\d{4}-\d\d-\d\dT/.test(call['when']) && !Number.isNaN(Date.parse(call['when'])), `${TASTE}: when, an ISO 8601 time`).toBe(true);
  return call;
}

describe(`${AC8} the check run's pictures of the find box, its ranked results and the picked place's card, and the one taste call on them`, () => {
  it(`${AC8} the check run types "chang" into the find box, picks the second result and lets the camera goto fly to it, takes the screenshots and the recording from the app at the reference window, and the recorded call on exactly those pictures says they look right; with none the run is INCONCLUSIVE, never PASS`, () => {
    const ev = temp();
    const out = temp();
    const doc = findPiece('find-900');
    const o = { rect: RECT, window: WINDOW };
    const view = scopeView(binOf('deep-show'), ev, D, doc, o, `${AC8} the find piece in the reference window`);

    const s = new Script();
    const shown = s.present(D, doc);
    const tab = s.key('Tab');
    const commits = TYPED.map((typed) => { s.text(typed.slice(-1)); return s.key('Enter'); });
    s.wait(SETTLE_MS);
    const typedAt = s.now;
    s.wait(SETTLE_MS);
    const [down, up] = s.click(toPanel(view, pointOnResult(2)));
    s.wait(EASE_MS);
    const flown = s.scope();
    s.wait(AFTER_EASE_MS);
    const end = s.now;

    const r = runShow(binOf('deep-show'), scenario(ev, [D], s.calls, o), `${AC8} the check run's scenario`);
    presented(r[shown]!, 'the find piece in the reference window');
    expect(focusOf(r[tab]!, 'after Tab'), 'Tab focuses the find box').toBe(FIND);
    commits.forEach((k, i) => {
      const a = appendedOf(r[k]!, `Enter after "${TYPED[i]}"`);
      expect(a.length === 1 && a[0]!['control'] === FIND ? a[0]!['value'] : entriesText(a), `Enter commits "${TYPED[i]}" as one entry of the find box`).toBe(TYPED[i]);
    });
    const picks = [...appendedOf(r[down]!, 'the press on the second result'), ...appendedOf(r[up]!, 'the release')];
    expect(picks.length === 1 && picks[0]!['control'] === PLACE ? pickText(picks[0]!['value']) : entriesText(picks), 'the click on the second result writes one pick entry with Xi\'an\'s key').toBe(pickText({ set: 0, key: [PICKED, 0] }));
    const after = viewOf(stateOf(r[flown]!, 'the scope after the goto'), 'the scope after the goto');
    expect(after.target.slice(0, 2), 'the camera goto has moved the view off its authored target to the picked row').not.toEqual(CAMERA_TARGET);

    const windowAt = (t: number, scale: number, name: string): Image =>
      runScreen(binOf('deep-show'), scenario(ev, [D], s.calls.filter((c) => at(c) <= t), o), join(out, name), t, scale, `${AC8} the window: ${name}`);
    const stills = { find: windowAt(typedAt, 2, 'find.png'), card: windowAt(end, 2, 'card.png') };
    for (const [k, im] of Object.entries(stills)) expect([im.width, im.height], `the ${k} screenshot is the reference window at 2×`).toEqual([WINDOW[0] * 2, WINDOW[1] * 2]);
    const step = (1000 / FRAMES_PER_SECOND) * MS;
    const frames = Array.from({ length: Math.floor((end - at(s.calls[shown]!)) / step) + 1 }, (_, k) => windowAt(at(s.calls[shown]!) + k * step, 1, `frame-${k}.png`));
    const files: Record<(typeof NAMES)[number], Buffer> = {
      'find-chang.png': pngBytes(stills.find),
      'card-picked.png': pngBytes(stills.card),
      'type-pick-goto.apng': encodeApng(frames, FRAMES_PER_SECOND),
    };
    const hashes = Object.fromEntries(NAMES.map((n) => [n, sha256(files[n])]));
    mkdirSync(join(REPO, SHOWN), { recursive: true });
    for (const n of NAMES) {
      const path = join(REPO, SHOWN, n);
      if (!existsSync(path) || sha256(readFileSync(path)) !== hashes[n]) writeFileSync(path, files[n]);
    }
    const listed = NAMES.map((n) => `  ${join(SHOWN, n)}  ${hashes[n]}`).join('\n');
    console.log(`${AC8}: the check run's pictures:\n${listed}`);

    const call = recordedCall();
    if (call === null) return inconclusive(`no taste call is recorded: attach these to the PR, show them to the owner\n${listed}\nand record the answer in ${TASTE} (README: The taste call)`);
    const by = `${String(call['who'])}, ${String(call['when'])}`;
    const recorded = (typeof call['screenshots'] === 'object' && call['screenshots'] !== null && !Array.isArray(call['screenshots']) ? call['screenshots'] : {}) as Record<string, JsonValue>;
    expect(Object.keys(recorded).sort(), `${TASTE}: screenshots names the three files`).toEqual([...NAMES].sort());
    const other = NAMES.filter((n) => recorded[n] !== hashes[n]);
    if (other.length) inconclusive(`the recorded call (${by}) was made on other pictures: ${other.map((n) => `${n} recorded ${String(recorded[n])}, drawn ${hashes[n]}`).join('; ')}; this run's are written for a new call`);
    if (call['verdict'] === 'looks_wrong') expect.fail(`the taste call (${by}) says they don't look right${typeof call['note'] === 'string' ? `: ${call['note']}` : ''}`);
    console.log(`${AC8}: taste call recorded by ${by}: looks right`);
  }, TIMEOUT);
});
