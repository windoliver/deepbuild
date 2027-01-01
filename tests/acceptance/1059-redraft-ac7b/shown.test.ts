import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { decodePng, encodeApng } from '../467/helpers.ts';
import { REPO, inconclusive, isObject, requireMetal, useBin, useDir, writeAsset, writeJson, type JsonValue } from '../526/gpu/helpers.ts';
import { brainProgram } from './brain.ts';
import { figureGlb } from './figure.ts';
import { AC7, FPS, RECORDED, STILLS, drawFigure, figureDoc, frameAt, offFrame, view3d, type Frame, type Still } from './scene.ts';

const OUT = join(REPO, 'target', 'acceptance', '1059-redraft-ac7b');
const TASTE = join(REPO, 'tests', 'acceptance', '1059-redraft-ac7b', 'TASTE.json');
const RECORDING = 'states.apng';
const STILL_NAMES = (Object.keys(STILLS) as Still[]).map((s) => `${s}.png`);
const NAMES = [...STILL_NAMES, RECORDING];
const TIMEOUT = 7_200_000;
const sha256 = (b: Buffer): string => createHash('sha256').update(b).digest('hex');

describe(`${AC7} the check run's pictures of one skinned figure's states, and the one taste call on them`, () => {
  const gpu = useBin('deep-gpu');
  const dir = useDir();

  it(`${AC7} the check run draws the idle, walk, run, jump and attack states of one skinned figure from an anim.states@1 table and records the state changes and blends from the renderer's own output, and the recorded call on exactly those pictures says they look right; with none the run is INCONCLUSIVE, never PASS`, () => {
    requireMetal();
    const out = dir();
    const files = [writeAsset(out, figureGlb()), writeAsset(out, brainProgram())];
    const doc = writeJson(out, 'states', figureDoc(files[0]!.sha, files[1]!.sha));
    const capture = [...new Set([...RECORDED, ...Object.values(STILLS)])].sort((a, b) => a - b);
    const frames = drawFigure(gpu(), out, view3d(doc, files, capture));
    const png = (f: Frame): Buffer => {
      expect(f.final, `frame ${f.frame}: its final target is written, named by its SHA-256`).toMatch(/^[0-9a-f]{64}$/);
      return readFileSync(join(out, `${f.final}.png`));
    };
    const stills = Object.entries(STILLS).map(([state, n]) => ({ name: `${state}.png`, frame: frameAt(frames, n) }));
    expect(stills.flatMap((s) => offFrame(s.frame, 0.85)), 'the figure stands inside every still').toEqual([]);
    const pictures = new Map<string, Buffer>(stills.map((s) => [s.name, png(s.frame)]));
    pictures.set(RECORDING, encodeApng(RECORDED.map((n) => decodePng(png(frameAt(frames, n)))), FPS / 3));
    mkdirSync(OUT, { recursive: true });
    const hashes = Object.fromEntries(NAMES.map((name) => { writeFileSync(join(OUT, name), pictures.get(name)!); return [name, sha256(pictures.get(name)!)]; }));
    const listed = NAMES.map((name) => `  target/acceptance/1059-redraft-ac7b/${name}  ${hashes[name]}`).join('\n');
    console.log(`${AC7}: the check run's pictures:\n${listed}`);
    if (!existsSync(TASTE)) inconclusive(`no taste call is recorded: attach these to the PR, show them in the session\n${listed}\nand record the answer in tests/acceptance/1059-redraft-ac7b/TASTE.json (README: The taste call)`);
    const call = JSON.parse(readFileSync(TASTE, 'utf8')) as JsonValue;
    expect(isObject(call), 'TASTE.json is an object').toBe(true);
    const c = call as Record<string, JsonValue>;
    expect([c['issue'], c['criterion']], 'TASTE.json names this criterion').toEqual([1059, '#1059.d4e3c62b']);
    expect(['looks_right', 'looks_wrong'], 'TASTE.json: verdict').toContain(c['verdict']);
    expect(String(c['who'] ?? '').trim(), 'TASTE.json: who made the call').not.toBe('');
    expect(Number.isNaN(Date.parse(String(c['when']))), 'TASTE.json: when, an ISO 8601 time').toBe(false);
    const recorded = isObject(c['screenshots']) ? c['screenshots'] : {};
    expect(Object.keys(recorded).sort(), 'TASTE.json: screenshots names the five stills and the recording').toEqual([...NAMES].sort());
    const other = NAMES.filter((name) => recorded[name] !== hashes[name]);
    if (other.length) inconclusive(`the recorded call was made on other pictures: ${other.join(', ')} differ from this run's`);
    expect(c['verdict'], `the taste call says they don't look right: ${String(c['note'] ?? '')}`).toBe('looks_right');
  }, TIMEOUT);
});
