import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { forGpu } from '../1921/helpers.ts';
import { brake } from '../251/helpers.ts';
import { REPO, asFile, frameOf, isObject, readAll, refusal, requireMetal, sha256, str, useBin, useDir, view3d, writeDoc } from '../284/helpers.ts';
import { decodePng, encodeApng } from '../419/helpers.ts';
import { SHOW_LOOK } from '../428/helpers.ts';
import { carBody } from './car.ts';
import { AC, LAB, TIMEOUT, inconclusive, none, type JsonObject, type JsonValue } from './helpers.ts';
import { standingPerson } from './person.ts';
import { CAMERA, streetScene } from './street.ts';

const SHOTS = join(REPO, 'docs', 'evidence', '5994');
const TASTE = join(REPO, 'tests', 'acceptance', '5994', 'TASTE.json');
const CRITERION = '#5994.31f1310f';
const FPS = 30;
const SECONDS = 4;
const FRAMES = SECONDS * FPS;
const KNOCK_AT = 120;
const DRIVER_BRAKES = brake(KNOCK_AT + 6, 8000);
const SIZE: [number, number] = [1120, 630];
const STILLS: Record<string, number> = { 'before.png': 24, 'knock.png': 33, 'after.png': 105 };
const RECORDING = 'knock.apng';
const NAMES = [...Object.keys(STILLS), RECORDING];

describe(`${AC[4]} a recording of the knock at 10 m/s and the one taste call on it`, () => {
  const gpu = useBin('deep-gpu');
  const dir = useDir();

  it(`${AC[4]} the check run draws a car knocking a person down at 10 m/s from the renderer's own output, and the recorded call on exactly those pictures says they look right; with none the run is INCONCLUSIVE, never PASS`, () => {
    requireMetal();
    const out = dir();
    const [person, car] = [asFile(out, standingPerson(SECONDS)), asFile(out, carBody())];
    const doc = writeDoc(out, forGpu(streetScene({ person: person.sha, car: car.sha, step: KNOCK_AT, seconds: SECONDS, camera: CAMERA }), 'knock-5994'));
    const [drawn] = readAll(gpu(), out, [
      { ...view3d({ doc, files: [person, car], fps: FPS, frames: FRAMES, size: SIZE, look: SHOW_LOOK, capture: 'every', targets: ['final'] }), tracks: { [LAB]: [DRIVER_BRAKES] } },
    ]);
    none(refusal(drawn!, 'the knock'), 'the check run draws the knock');
    const frames = Array.from({ length: FRAMES }, (_, n) => {
      const f = frameOf(drawn!, n, 'the knock');
      if (typeof f === 'string') return expect.fail(f);
      const hash = str(f.raw['final'], `the knock: frame ${n}'s final target`);
      const bytes = readFileSync(join(out, `${hash}.png`));
      expect(sha256(bytes), `the knock: frame ${n}'s PNG hashes to its name`).toBe(hash);
      return bytes;
    });
    const pictures: Record<string, Buffer> = { ...Object.fromEntries(Object.entries(STILLS).map(([name, n]) => [name, frames[n]!])), [RECORDING]: encodeApng(frames.map(decodePng), FPS) };
    mkdirSync(SHOTS, { recursive: true });
    const hashes = Object.fromEntries(NAMES.map((n) => { writeFileSync(join(SHOTS, n), pictures[n]!); return [n, sha256(pictures[n]!)]; }));
    const listed = NAMES.map((n) => `  docs/evidence/5994/${n}  ${hashes[n]}`).join('\n');
    console.log(`${AC[4]}: the check run's pictures:\n${listed}`);

    if (!existsSync(TASTE)) inconclusive(`no taste call is recorded: attach these to the PR, show them to the owner\n${listed}\nand record the answer in tests/acceptance/5994/TASTE.json`);
    const call = JSON.parse(readFileSync(TASTE, 'utf8')) as JsonValue;
    expect(isObject(call), 'TASTE.json is an object').toBe(true);
    const c = call as JsonObject;
    expect([c['issue'], c['criterion']], 'TASTE.json: issue and criterion').toEqual([5994, CRITERION]);
    expect(['looks_right', 'looks_wrong'], 'TASTE.json: verdict').toContain(c['verdict']);
    expect(typeof c['who'] === 'string' && c['who'].trim() !== '', 'TASTE.json: who made the call').toBe(true);
    expect(typeof c['when'] === 'string' && !Number.isNaN(Date.parse(c['when'])), 'TASTE.json: when, an ISO 8601 time').toBe(true);
    const recorded = (isObject(c['screenshots']) ? c['screenshots'] : {}) as Record<string, JsonValue>;
    expect(Object.keys(recorded).sort(), 'TASTE.json names the stills and the recording').toEqual([...NAMES].sort());
    const other = NAMES.filter((n) => recorded[n] !== hashes[n]);
    if (other.length) inconclusive(`the recorded call was made on other pictures than this run's: ${other.join(', ')}; this run's are written for a new call`);
    if (c['verdict'] === 'looks_wrong') expect.fail(`the taste call (${String(c['who'])}, ${String(c['when'])}) says they don't look right`);
  }, TIMEOUT);
});
