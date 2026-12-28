import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { forGpu } from '../1921/helpers.ts';
import { decodePng, encodeApng } from '../419/helpers.ts';
import { framesOf, runGpu } from '../526/gpu/helpers.ts';
import { REPO, asFile, isObject, none, requireMetal, sha256, str, useBin, useDir, writeDoc } from '../284/helpers.ts';
import { AC, TIMEOUT, inconclusive, type JsonObject, type JsonValue } from '../5994/helpers.ts';
import { carBody } from '../5994/car.ts';
import { standingPerson } from '../5994/person.ts';
import { drawCall, shownOf } from './frames.ts';
import { FPS, FRAMES, KNOCK_FRAME, SPAN_S, knockScene } from './scene.ts';
import { pictureFaults, storyFaults } from './seen.ts';

const SHOTS = join(REPO, 'docs', 'evidence', '5994');
const TASTE = join(REPO, 'tests', 'acceptance', '5994-redraft-ac4', 'TASTE.json');
const CRITERION = '#5994.31f1310f';
const STILLS: [number, string][] = [[KNOCK_FRAME - 8, 'redraft-car-comes.png'], [KNOCK_FRAME + 8, 'redraft-knocked.png'], [FRAMES - 1, 'redraft-after.png']];
const RECORDING = 'redraft-knock.apng';
const NAMES = [...STILLS.map(([, name]) => name), RECORDING];

describe(`${AC[4]} the recording of the knock and the one taste call on it`, () => {
  const gpu = useBin('deep-gpu');
  const dir = useDir();

  it(`${AC[4]} a recording from the renderer's own frames shows a car at 10 m/s knock a person down on a road and what becomes of each, and the recorded call on exactly these pictures says they look right; with none the run is INCONCLUSIVE, never PASS`, () => {
    requireMetal();
    const out = dir();
    const [person, car] = [asFile(out, standingPerson(SPAN_S)), asFile(out, carBody())];
    const doc = writeDoc(out, forGpu(knockScene(person.sha, car.sha), 'knock-5994'));
    const [reply] = runGpu(gpu(), out, [drawCall(doc, [person, car])]);
    const drawn = framesOf(reply!, 'the knock');
    expect(drawn.map((f) => f['frame']), 'the recording holds every frame once, in order').toEqual(Array.from({ length: FRAMES }, (_, n) => n));
    const png = (hash: JsonValue | undefined, what: string): Buffer => {
      const bytes = readFileSync(join(out, `${str(hash, what)}.png`));
      expect(sha256(bytes), `${what} hashes to its name`).toBe(hash);
      return bytes;
    };
    const shown = drawn.map((f) => shownOf(f, png));

    mkdirSync(SHOTS, { recursive: true });
    const hashes: Record<string, string> = {};
    const keep = (name: string, bytes: Buffer): void => { writeFileSync(join(SHOTS, name), bytes); hashes[name] = sha256(bytes); };
    for (const [n, name] of STILLS) keep(name, png(drawn[n]!['final'], `frame ${n}`));
    keep(RECORDING, encodeApng(drawn.map((f, n) => decodePng(png(f['final'], `frame ${n}`))), FPS));
    const listed = NAMES.map((name) => `  docs/evidence/5994/${name}  ${hashes[name]}`).join('\n');
    const { faults, least } = pictureFaults(shown);
    console.log(`${AC[4]}: written from this run's own frames:\n${listed}\nthe least over the frames each is held in:\n${Object.entries(least).map(([what, v]) => `  ${what}: ${v.toFixed(1)}`).join('\n')}`);
    none([...storyFaults(shown), ...faults], 'the recording shows the knock, so a call on it means something');

    if (!existsSync(TASTE)) inconclusive(`no taste call is recorded: attach these to the PR, show them to the owner\n${listed}\nand record the answer in tests/acceptance/5994-redraft-ac4/TASTE.json`);
    const call = JSON.parse(readFileSync(TASTE, 'utf8')) as JsonValue;
    expect(isObject(call), 'TASTE.json is an object').toBe(true);
    const c = call as JsonObject;
    expect(c['issue'], 'TASTE.json: issue').toBe(5994);
    expect(c['criterion'], 'TASTE.json: criterion').toBe(CRITERION);
    expect(['looks_right', 'looks_wrong'], 'TASTE.json: verdict').toContain(c['verdict']);
    expect(typeof c['who'] === 'string' && c['who'].trim() !== '', 'TASTE.json: who made the call').toBe(true);
    expect(typeof c['when'] === 'string' && !Number.isNaN(Date.parse(c['when'])), 'TASTE.json: when, an ISO 8601 time').toBe(true);
    const maker = isObject(c['maker']) ? c['maker'] : {};
    const byPerson = typeof maker['person'] === 'string' && maker['person'].trim() !== '';
    const byAgent = isObject(maker['agent']) && 'model' in maker['agent'] && 'session' in maker['agent'];
    expect(Object.keys(maker).length === 1 && (byPerson || byAgent), 'TASTE.json: maker is one person or one agent {model, session}').toBe(true);
    const recorded = isObject(c['screenshots']) ? c['screenshots'] : {};
    expect(Object.keys(recorded).sort(), 'TASTE.json names the three stills and the recording').toEqual([...NAMES].sort());
    const other = NAMES.filter((name) => recorded[name] !== hashes[name]);
    if (other.length) inconclusive(`the recorded call was made on other pictures than this run's: ${other.map((name) => `${name} recorded ${String(recorded[name])}, drawn ${hashes[name]}`).join('; ')}`);
    if (c['verdict'] === 'looks_wrong') expect.fail(`the taste call (${String(c['who'])}, ${String(c['when'])}) says it doesn't look right`);
  }, TIMEOUT);
});
