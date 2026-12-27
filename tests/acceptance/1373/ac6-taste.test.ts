import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  EXPECTED_KM, FLANKS, MS, PICKS, REFERENCE_SCALE, REFERENCE_WINDOW, REPO, Script, TIMEOUT, cone, flankPoint, flatMap, inconclusive, isObject, measureIn, metresPerPx,
  notPresented, onPlate, pngSize, readingText, requireMetal, runScreen, runShow, scenario, sha256, show, snapClearance, toScreen, useShow, useTemp, type Fixture,
  type JsonObject, type JsonValue,
} from './helpers.ts';

const AC6 = 'AC6 #1373.fccf350b';
const CRITERION = '#1373.fccf350b';
const bin = useShow();
const temp = useTemp();
const EVIDENCE = join(REPO, 'docs', 'evidence', '1373');
const TASTE = join(REPO, 'tests', 'acceptance', '1373', 'TASTE.json');
const NAMES = ['measure-plate.png', 'hover-cone.png'] as const;
const PIXELS = [REFERENCE_WINDOW[0] * REFERENCE_SCALE, REFERENCE_WINDOW[1] * REFERENCE_SCALE];

function picture(f: Fixture, s: Script, check: (r: JsonObject[]) => void, what: string): Buffer {
  const sc = scenario(temp(), f.id, f.size, s.calls, { window: REFERENCE_WINDOW });
  const answer = runShow(bin(), sc, `AC6 ${what}`);
  expect(answer.ok, `deep-show run takes the scenario: ${show(answer.raw, 2000)}`).toBe(true);
  check(answer.replies);
  const out = join(temp(), 'shot.png');
  const t = Number(s.calls[s.calls.length - 1]!['at']) + 300 * MS;
  const drawn = runScreen(bin(), sc, out, t, REFERENCE_SCALE, `AC6 ${what}`);
  expect(drawn['ok'], `deep-show screen draws the app's window: ${show(drawn, 1500)}`).toBe(true);
  const bytes = readFileSync(out);
  expect(pngSize(bytes), `${what}: the screenshot is the reference window at 2×`).toEqual(PIXELS);
  return bytes;
}

describe(`${AC6} the check run's pictures of a measure on a plate and a hover on a cone, and the one taste call on them`, () => {
  it(`${AC6} the check run takes a measure on a plate and a hover on a cone from the fixture documents at the reference window, and the recorded call on exactly those says they look right; with none the run is INCONCLUSIVE, never PASS`, () => {
    requireMetal();
    const plate = flatMap(9, 'albers', REFERENCE_WINDOW);
    const targets = PICKS.map((p) => onPlate(plate.map, p));
    for (const t of targets) expect(snapClearance(plate.plate, t), 'the fixture: each pick lies at least 16 px from every snap point').toBeGreaterThanOrEqual(16 * metresPerPx(plate.cam));
    const ms = new Script();
    const shownPlate = ms.present(plate.id, plate.document);
    ms.measure(true);
    ms.click(toScreen(plate.cam, [targets[0]![0], 0, targets[0]![1]]));
    const measuredAt = ms.click(toScreen(plate.cam, [targets[1]![0], 0, targets[1]![1]]));
    const plateBytes = picture(plate, ms, (r) => {
      expect(notPresented(r[shownPlate]), 'the plate is presented at the reference window').toBe('');
      const m = measureIn(r[measuredAt]);
      expect(Math.abs((m.reading?.km ?? Infinity) - EXPECTED_KM), `the picture shows a measure of ${EXPECTED_KM} km: ${readingText(m)}`).toBeLessThanOrEqual(0.1);
    }, 'the measure on the plate');

    const hill = cone(10, REFERENCE_WINDOW);
    const hs = new Script();
    const shownCone = hs.present(hill.id, hill.document);
    hs.measure(true);
    const hovered = hs.hover(toScreen(hill.cam, flankPoint(FLANKS.east)));
    const coneBytes = picture(hill, hs, (r) => {
      expect(notPresented(r[shownCone]), 'the cone is presented at the reference window').toBe('');
      const m = measureIn(r[hovered]);
      expect(m.reading?.geo?.slope_deg, `the picture shows a hover reading on the cone's east flank: ${readingText(m)}`).toEqual(expect.any(Number));
    }, 'the hover on the cone');

    const files: Record<(typeof NAMES)[number], Buffer> = { 'measure-plate.png': plateBytes, 'hover-cone.png': coneBytes };
    const hashes = Object.fromEntries(NAMES.map((n) => [n, sha256(files[n])]));
    mkdirSync(EVIDENCE, { recursive: true });
    for (const n of NAMES) {
      const path = join(EVIDENCE, n);
      if (!existsSync(path) || sha256(readFileSync(path)) !== hashes[n]) writeFileSync(path, files[n]);
    }
    const listed = NAMES.map((n) => `  docs/evidence/1373/${n}  ${hashes[n]}`).join('\n');
    console.log(`${AC6}: the check run's pictures:\n${listed}`);

    if (!existsSync(TASTE)) inconclusive(`no taste call is recorded: attach these to the PR, show them in the session\n${listed}\nand record the answer in tests/acceptance/1373/TASTE.json (README: The taste call)`);
    const parsed = JSON.parse(readFileSync(TASTE, 'utf8')) as JsonValue;
    expect(isObject(parsed), 'TASTE.json is an object').toBe(true);
    const call = parsed as JsonObject;
    expect([call['issue'], call['criterion']], 'TASTE.json names this criterion').toEqual([1373, CRITERION]);
    expect(['looks_right', 'looks_wrong'], 'TASTE.json: verdict').toContain(call['verdict']);
    expect(Number.isNaN(Date.parse(String(call['when']))), 'TASTE.json: when, an ISO 8601 time').toBe(false);
    const recorded = call['screenshots'];
    expect(isObject(recorded), 'TASTE.json: screenshots, by name').toBe(true);
    const names = recorded as JsonObject;
    expect(Object.keys(names).sort(), 'TASTE.json: screenshots names the two pictures').toEqual([...NAMES].sort());
    const other = NAMES.filter((n) => names[n] !== hashes[n]);
    if (other.length) inconclusive(`the recorded call was made on other pictures than this run's: ${other.map((n) => `${n} recorded ${String(names[n])}, taken ${hashes[n]}`).join('; ')}`);
    expect(call['verdict'], `the taste call says they don't look right: ${String(call['note'] ?? '')}`).toBe('looks_right');
  }, TIMEOUT);
});
