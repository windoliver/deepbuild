import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { REPO, asFile, frameOf, isObject, readAll, refusal, requireMetal, sha256, str, useBin, useDir, view3d, writeDoc } from '../284/helpers.ts';
import { decodePng, encodeApng } from '../419/helpers.ts';
import { SHOW_LOOK } from '../428/helpers.ts';
import { carBody } from '../5994/car.ts';
import { AC, LAB, TIMEOUT, inconclusive, none, type JsonObject, type JsonValue } from '../5994/helpers.ts';
import { standingPerson } from '../5994/person.ts';
import { CAMERA, FPS, FRAMES, SIZE, SPAN_S, TRACK } from '../5994-redraft2-ac4/scene.ts';
import { PATHS, readings, seenIn, stillsOf, unseen } from '../5994-redraft2-ac4/seen.ts';
import { broken, poseIn, spoken } from './motion.ts';
import { livingScene } from './scene.ts';

const ISSUE = 5994;
const CRITERION = '#5994.31f1310f';
const SHOTS = join(REPO, 'docs', 'evidence', String(ISSUE));
const TASTE_FILE = 'tests/acceptance/5994-redraft3-ac4/TASTE.json';
const TASTE = join(REPO, TASTE_FILE);
const RECORDING = 'redraft3-knock.apng';
const BEHIND_THE_CAR: typeof CAMERA = { ...CAMERA, position: [0, 1.6, -30], target: [0, 1, 4], fov: 30 };

function settledBy(hashes: Record<string, string>, listed: string): void {
  if (!existsSync(TASTE)) inconclusive(`no taste call is recorded: attach these to the PR, show them to the owner\n${listed}\nand record the answer in ${TASTE_FILE}`);
  const call = JSON.parse(readFileSync(TASTE, 'utf8')) as JsonValue;
  expect(isObject(call), 'TASTE.json is an object').toBe(true);
  const c = call as JsonObject;
  expect(c['issue'], 'TASTE.json: issue').toBe(ISSUE);
  expect(c['criterion'], 'TASTE.json: criterion').toBe(CRITERION);
  expect(['looks_right', 'looks_wrong'], 'TASTE.json: verdict').toContain(c['verdict']);
  expect(typeof c['who'] === 'string' && c['who'].trim() !== '', 'TASTE.json: who made the call').toBe(true);
  expect(typeof c['when'] === 'string' && !Number.isNaN(Date.parse(c['when'])), 'TASTE.json: when, an ISO 8601 time').toBe(true);
  const maker = isObject(c['maker']) ? Object.keys(c['maker']) : [];
  expect(maker.length === 1 && ['person', 'agent'].includes(maker[0]!), 'TASTE.json: maker, one of person or agent').toBe(true);
  const recorded = (isObject(c['screenshots']) ? c['screenshots'] : {}) as Record<string, JsonValue>;
  const names = [...new Set([...Object.keys(hashes), ...Object.keys(recorded)])].sort();
  const other = names.filter((n) => recorded[n] !== hashes[n]);
  if (other.length) inconclusive(`the recorded call was made on other pictures than this run's: ${other.map((n) => `${n} recorded ${String(recorded[n])}, drawn ${String(hashes[n])}`).join('; ')}`);
  if (c['verdict'] === 'looks_wrong') expect.fail(`the taste call (${String(c['who'])}, ${String(c['when'])}) says they don't look right`);
}

describe(`${AC[4]} a car at 10 m/s knocks a person down, who moves as a living body does: three stills, the recording and the one taste call on them`, () => {
  const gpu = useBin('deep-gpu');
  const dir = useDir();

  it(`${AC[4]} the check run records the knock from the renderer's own frames, a viewer can see the person stand, the car meet them, and where each ends, no joint folds a way a person's can't, no part of them passes through the car or jumps, they are swept off their feet onto its front, and the recorded call on exactly these pictures says they look right; with none the run is INCONCLUSIVE, never PASS`, () => {
    requireMetal();
    const out = dir();
    const [person, car] = [asFile(out, standingPerson(SPAN_S)), asFile(out, carBody())];
    const doc = writeDoc(out, livingScene({ person: person.sha, car: car.sha }));
    const call = { ...view3d({ doc, files: [person, car], fps: FPS, frames: FRAMES, size: SIZE, look: SHOW_LOOK, capture: 'every', targets: ['final'], evaluate: PATHS }), tracks: { [LAB]: TRACK } };
    const [reply] = readAll(gpu(), out, [call]);
    none(refusal(reply!, 'the knock'), 'the check run draws the knock');
    const drawn = Array.from({ length: FRAMES }, (_, n) => {
      const f = frameOf(reply!, n, 'the knock');
      return typeof f === 'string' ? expect.fail(f) : f;
    });
    const png = (n: number): Buffer => {
      const hash = str(drawn[n]!.raw['final'], `frame ${n}'s final target`);
      const bytes = readFileSync(join(out, `${hash}.png`));
      expect(sha256(bytes), `frame ${n}'s PNG hashes to its name`).toBe(hash);
      return bytes;
    };

    const film = drawn.map((f) => seenIn(f.raw));
    none(unseen(film), 'what a viewer of this recording can\'t see');
    expect(unseen(film, BEHIND_THE_CAR).join('\n'), 'the same check through a camera behind the car says what hides the person').toMatch(/^frame \d+: the car or the road hides the person's /m);
    const poses = drawn.map((f) => poseIn(f.raw));
    console.log(`${AC[4]}: ${readings(film)}; ${spoken(poses)}`);
    none(broken(poses), 'what a real body never does when a car hits it');

    const pictures: [string, Buffer][] = [
      ...stillsOf(film).map(([n, name]): [string, Buffer] => [name.replace('redraft2-', 'redraft3-'), png(n)]),
      [RECORDING, encodeApng(film.map((s) => decodePng(png(s.frame))), FPS)],
    ];
    mkdirSync(SHOTS, { recursive: true });
    const hashes: Record<string, string> = {};
    for (const [name, bytes] of pictures) { writeFileSync(join(SHOTS, name), bytes); hashes[name] = sha256(bytes); }
    const listed = Object.entries(hashes).map(([name, hash]) => `  docs/evidence/${ISSUE}/${name}  ${hash}`).join('\n');
    console.log(`${AC[4]}: the check run's pictures:\n${listed}`);
    settledBy(hashes, listed);
  }, TIMEOUT);
});
