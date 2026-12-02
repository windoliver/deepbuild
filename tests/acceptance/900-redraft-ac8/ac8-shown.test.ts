import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  MS, REPO, Script, TIMEOUT, appendedOf, binOf, encodeApng, entriesText, focusOf, inconclusive, isObject, pngBytes, prebuild, presented,
  runScreen, runShow, scenario, scopeView, sha256, show, stateOf, toPanel, useTemp, viewOf, type Image, type JsonObject, type JsonValue, type Rect,
} from '../542/helpers.ts';
import { CHOOSE, FIND, XIAN, XIAN_RANK, findDoc, resultCentre } from './places.ts';

prebuild('deep-show');
const temp = useTemp();

const CRITERION = '#900.76102d4f';
const AC8 = `AC8 ${CRITERION}`;
const DOC = '01JB900D000000000000000008';
const SHOWN = join('docs', 'evidence', '900-redraft-ac8');
const TASTE = join('tests', 'acceptance', '900-redraft-ac8', 'TASTE.json');
const WINDOW: [number, number] = [1512, 982];
const RECT: Rect = [0, 0, 1512, 982];
const QUERY = 'chang';
const FRAMES_PER_SECOND = 10;
const GOTO_PX = 0.5;
const NAMES = ['find-chang.png', 'card-xian.png', 'type-pick-goto.apng'] as const;

const at = (call: JsonObject | undefined): number => Number(call?.['at']);
const SESSION_NAME = 'Claude Code: find a place';

function played(evidence: string, calls: JsonObject[], o: { rect: Rect; window: [number, number] }): JsonObject {
  const sc = scenario(evidence, [DOC], calls, o);
  const sessions = Object.entries(sc['sessions'] as JsonObject).map(([id, v]) => [id, { ...(v as JsonObject), name: SESSION_NAME }]);
  return { ...sc, sessions: Object.fromEntries(sessions) };
}

function onlyEntryOf(replies: JsonObject[], what: string): JsonObject {
  const entries = replies.flatMap((r, k) => appendedOf(r, `${what}, reply ${k}`));
  expect(entries.length, `${what} writes exactly one entry: ${entriesText(entries)}`).toBe(1);
  return entries[0]!;
}

function recordedCall(): Record<string, JsonValue> | null {
  if (!existsSync(join(REPO, TASTE))) return null;
  let call: JsonValue;
  try { call = JSON.parse(readFileSync(join(REPO, TASTE), 'utf8')) as JsonValue; } catch (e) { return expect.fail(`${TASTE} is not JSON: ${(e as Error).message}`); }
  expect(isObject(call), `${TASTE} is an object`).toBe(true);
  const c = call as Record<string, JsonValue>;
  expect(c['issue'], `${TASTE}: issue`).toBe(900);
  expect(c['criterion'], `${TASTE}: criterion`).toBe(CRITERION);
  expect(['looks_right', 'looks_wrong'], `${TASTE}: verdict`).toContain(c['verdict']);
  expect(typeof c['who'] === 'string' && c['who'].trim() !== '', `${TASTE}: who made the call`).toBe(true);
  expect(typeof c['when'] === 'string' && /^\d{4}-\d\d-\d\dT/.test(c['when']) && !Number.isNaN(Date.parse(c['when'])), `${TASTE}: when, an ISO 8601 time`).toBe(true);
  return c;
}

describe(`${AC8} the check run's pictures of the find box, its ranked results and the picked place's card, and the one taste call on them`, () => {
  it(`${AC8} the check run takes the find box with "chang" and its ranked results, the card for the picked place and a recording of typing, picking and the 0.4 s camera goto from the app at the reference window, and the recorded call on exactly those pictures says they look right; with none the run is INCONCLUSIVE, never PASS`, () => {
    const evidence = temp();
    const out = temp();
    const doc = findDoc();
    const o = { rect: RECT, window: WINDOW };
    const view = scopeView(binOf('deep-show'), evidence, DOC, doc, o, 'AC8 the find piece in the reference window');

    const s = new Script();
    s.present(DOC, doc);
    const shown = s.scope();
    const tab = s.key('Tab');
    const commits = [...QUERY].map((letter) => {
      s.wait(200);
      s.text(letter);
      return s.key('Enter');
    });
    s.wait(400);
    const [down, up] = s.click(toPanel(view, resultCentre(XIAN_RANK)));
    s.wait(500);
    const after = s.scope();

    const r = runShow(binOf('deep-show'), played(evidence, s.calls, o), 'AC8 the check run\'s scenario');
    presented(r[0]!, 'the find piece in the reference window');
    expect(focusOf(r[tab]!, 'after Tab'), 'Tab puts the focus in the find box').toBe(FIND);
    commits.forEach((k, i) => {
      const entry = onlyEntryOf([r[k]!], `Enter after "${QUERY.slice(0, i + 1)}"`);
      expect([entry['control'], entry['value']], `Enter commits the find box's "${QUERY.slice(0, i + 1)}"`).toEqual([FIND, QUERY.slice(0, i + 1)]);
    });
    const picked = onlyEntryOf([r[down]!, r[up]!], `the click on result ${XIAN_RANK}`);
    expect([picked['control'], picked['value']], `the click on result ${XIAN_RANK} picks Xi'an's row`).toEqual([CHOOSE, { set: 0, key: [XIAN, 0] }]);
    const landed = viewOf(stateOf(r[after]!, 'the scope after the goto'), 'the scope after the goto');
    const [cx, cy] = resultCentre(XIAN_RANK);
    const offPx = Math.hypot(landed.target[0]! - cx, landed.target[1]! - cy) * RECT[2] / landed.width;
    expect(offPx, `the goto centres the view on Xi'an's row (${cx}, ${cy}) after its 0.4 s ease: the camera stands at ${show(landed.target)}`).toBeLessThanOrEqual(GOTO_PX);

    const screen = (t: number, scale: number, name: string): Image => {
      const prefix = s.calls.filter((c) => at(c) <= t);
      return runScreen(binOf('deep-show'), played(evidence, prefix, o), join(out, name), t, scale, `AC8 the window: ${name}`);
    };
    const stills = {
      find: screen(at(s.calls[commits[commits.length - 1]!]) + 300 * MS, 2, 'find.png'),
      card: screen(at(s.calls[after]) + 300 * MS, 2, 'card.png'),
    };
    for (const [k, im] of Object.entries(stills)) expect([im.width, im.height], `the ${k} screenshot is the reference window at 2×`).toEqual([WINDOW[0] * 2, WINDOW[1] * 2]);
    const step = MS * 1000 / FRAMES_PER_SECOND;
    const first = at(s.calls[shown]);
    const count = Math.floor((at(s.calls[after]) + 300 * MS - first) / step) + 1;
    const frames = Array.from({ length: count }, (_, k) => screen(first + k * step, 1, `frame-${k}.png`));
    const files: Record<(typeof NAMES)[number], Buffer> = {
      'find-chang.png': pngBytes(stills.find),
      'card-xian.png': pngBytes(stills.card),
      'type-pick-goto.apng': encodeApng(frames, FRAMES_PER_SECOND),
    };
    const hashes = Object.fromEntries(NAMES.map((n) => [n, sha256(files[n])])) as Record<string, string>;
    mkdirSync(join(REPO, SHOWN), { recursive: true });
    for (const n of NAMES) {
      const path = join(REPO, SHOWN, n);
      if (!existsSync(path) || sha256(readFileSync(path)) !== hashes[n]) writeFileSync(path, files[n]);
    }
    const listed = NAMES.map((n) => `  ${join(SHOWN, n)}  ${hashes[n]}`).join('\n');
    console.log(`${AC8}: the check run's pictures:\n${listed}`);

    const call = recordedCall() ?? inconclusive(`no taste call is recorded: attach these to the PR, show them to the owner\n${listed}\nand record the answer in ${TASTE} (README: The taste call)`);
    const recorded = (isObject(call['screenshots']) ? call['screenshots'] : {}) as Record<string, JsonValue>;
    expect(Object.keys(recorded).sort(), `${TASTE}: screenshots names the three files`).toEqual([...NAMES].sort());
    const by = `${String(call['who'])}, ${String(call['when'])}`;
    const other = NAMES.filter((n) => recorded[n] !== hashes[n]);
    if (other.length) inconclusive(`the recorded call (${by}) was made on other pictures: ${other.map((n) => `${n} recorded ${String(recorded[n])}, drawn ${hashes[n]}`).join('; ')}; this run's are written for a new call`);
    if (call['verdict'] === 'looks_wrong') expect.fail(`the taste call (${by}) says they don't look right${typeof call['note'] === 'string' ? `: ${call['note']}` : ''}`);
    console.log(`${AC8}: taste call recorded by ${by}: looks right`);
  }, TIMEOUT);
});
