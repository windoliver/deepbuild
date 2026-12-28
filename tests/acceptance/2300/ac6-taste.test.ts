import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { CONTROL, ROWS, padDoc } from './fixtures.ts';
import {
  DOC, REPO, Script, TIMEOUT, appendedOf, entriesText, focusOf, getEvidence, inconclusive, num, obj, padOf, prebuild, presented, runShow, scenario,
  sha256, str, useTemp, type JsonValue,
} from './helpers.ts';

const AC6 = 'AC6 #2300.20ea469c';
prebuild();
const temp = useTemp();
const D = DOC(6);
const EVIDENCE = join(REPO, 'docs', 'evidence', '2300');
const TASTE = join(REPO, 'tests', 'acceptance', '2300', 'TASTE.json');
const CRITERION = '#2300.20ea469c';
const NAMES = ['grid-closed.png', 'grid-open.png', 'grid-two-letters.png'] as const;
const PNG = '89504e470d0a1a0a';

describe(`${AC6} the check run's frames of the grid, and the one taste call on them`, () => {
  it(`${AC6} the check run takes the frames of the grid closed, open on its first cell and after two letters from the canvas's own frames, and the recorded call on exactly those frames says they look right; with none the run is INCONCLUSIVE, never PASS`, () => {
    const ev = temp();
    const s = new Script();
    s.present(D, padDoc('initials-taste', { control: { rows: ROWS } }));
    const tab = s.key('Tab');
    const closed = s.view();
    const open = s.pad('south');
    const opened = s.view();
    const typed = [s.pad('south'), s.pad('right'), s.pad('south')];
    const two = s.view();
    const r = runShow(scenario(ev, D, s.calls), 'AC6 the check run\'s scenario');
    presented(r[0]!, 'the initials fixture');
    expect(focusOf(r[tab]!, 'after Tab'), 'Tab focuses the text control, its grid closed').toBe(CONTROL);
    expect(padOf(r[tab]!, 'after Tab'), 'the grid is closed before south').toBeNull();
    const pad = padOf(r[open[0]]!, 'south');
    expect(pad?.focus.grapheme, 'south opens the grid on its first cell, "A"').toBe('A');
    const last = padOf(r[typed[2]![0]]!, 'the second letter');
    expect(last?.focus.grapheme, 'after "A", right and "B" the grid is open on "B"').toBe('B');
    const wrote = [...open, ...typed.flat()].flatMap((i) => appendedOf(r[i]!, `input ${i}`));
    expect(wrote, `typing two letters writes no entry: ${entriesText(wrote)}`).toEqual([]);

    const frames = [closed, opened, two].map((i, k) => {
      const snap = obj(obj(r[i]!, `view ${k}`)['snapshot'], `view ${k}: snapshot (the panel's own frame)`);
      num(snap['w'], `view ${k}: snapshot.w`);
      num(snap['h'], `view ${k}: snapshot.h`);
      const bytes = getEvidence(ev, str(snap['sha256'], `view ${k}: snapshot.sha256`), `view ${k}`);
      expect(bytes.subarray(0, 8).toString('hex'), `view ${k}'s frame is a PNG`).toBe(PNG);
      return bytes;
    });
    const files = Object.fromEntries(NAMES.map((n, k) => [n, frames[k]!]));
    const hashes = Object.fromEntries(NAMES.map((n) => [n, sha256(files[n]!)]));
    expect(new Set(Object.values(hashes)).size, 'the three frames are three different pictures').toBe(3);
    mkdirSync(EVIDENCE, { recursive: true });
    for (const n of NAMES) {
      const path = join(EVIDENCE, n);
      if (!existsSync(path) || sha256(readFileSync(path)) !== hashes[n]) writeFileSync(path, files[n]!);
    }
    const listed = NAMES.map((n) => `  docs/evidence/2300/${n}  ${hashes[n]}`).join('\n');
    console.log(`${AC6}: the check run's frames:\n${listed}`);

    if (!existsSync(TASTE)) inconclusive(`no taste call is recorded: attach these to the PR, show them to the owner\n${listed}\nand record the answer in tests/acceptance/2300/TASTE.json (README: The taste call)`);
    let parsed: JsonValue;
    try { parsed = JSON.parse(readFileSync(TASTE, 'utf8')) as JsonValue; } catch (e) { return expect.fail(`TASTE.json is not JSON: ${(e as Error).message}`); }
    expect(typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed), 'TASTE.json is an object').toBe(true);
    const call = parsed as Record<string, JsonValue>;
    expect(call['issue'], 'TASTE.json: issue').toBe(2300);
    expect(call['criterion'], 'TASTE.json: criterion').toBe(CRITERION);
    expect(['looks_right', 'looks_wrong'], 'TASTE.json: verdict').toContain(call['verdict']);
    expect(typeof call['who'] === 'string' && call['who'].trim() !== '', 'TASTE.json: who made the call').toBe(true);
    expect(typeof call['when'] === 'string' && /^\d{4}-\d\d-\d\dT/.test(call['when']) && !Number.isNaN(Date.parse(call['when'])), 'TASTE.json: when, an ISO 8601 time').toBe(true);
    const recorded = (call['screenshots'] ?? {}) as Record<string, JsonValue>;
    const other = NAMES.filter((n) => recorded[n] !== hashes[n]);
    if (other.length || Object.keys(recorded).length !== NAMES.length) inconclusive(`the recorded call (${String(call['who'])}, ${String(call['when'])}) was made on other frames: ${other.join(', ') || 'other names'} differ from this run's; this run's are written for a new call`);
    if (call['verdict'] === 'looks_wrong') expect.fail(`the taste call (${String(call['who'])}, ${String(call['when'])}) says they don't look right${typeof call['note'] === 'string' ? `: ${call['note']}` : ''}`);
    console.log(`${AC6}: taste call recorded by ${String(call['who'])} at ${String(call['when'])}: looks right`);
  }, TIMEOUT);
});
