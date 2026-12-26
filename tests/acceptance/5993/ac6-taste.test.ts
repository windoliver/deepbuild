import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { forGpu } from '../1921/helpers.ts';
import { REPO, frameOf, readAll, refusal, requireMetal, sha256, str, useBin, useDir, view3d, writeDoc, type Reading } from '../284/helpers.ts';
import { SHOW_LOOK } from '../428/helpers.ts';
import { CRASHED, HUNG, crashedScene, crashedTrack, hungScene } from './car.ts';
import { AC, CAR, HINGE, LAB, RATE, WALL } from './fixtures.ts';
import { TIMEOUT, ask, givesOf, inconclusive, isObject, none, prebuild, rowsOf, type JsonObject, type JsonValue } from './helpers.ts';

prebuild();

const SHOTS = join(REPO, 'docs', 'evidence', '5993');
const TASTE = join(REPO, 'tests', 'acceptance', '5993', 'TASTE.json');
const CRITERION = '#5993.0ef2ae41';
const FPS = 60;
const NAMES = ['before.png', 'dented.png', 'repaired.png', 'door.png'] as const;

describe(`${AC[6]} the stills of the car and its door, and the one taste call on them`, () => {
  const gpu = useBin('deep-gpu');
  const dir = useDir();

  it(`${AC[6]} the check run takes the car before and after its three hits and after the repair, and a hanging door, from the renderer's own output, and the recorded call on exactly those says they look right; with none the run is INCONCLUSIVE, never PASS`, () => {
    requireMetal();
    const [crashed, hung] = [crashedScene(), hungScene()];
    const bake = (scene: JsonObject, steps: number, track: JsonObject[]): JsonObject => ({ call: 'bake', scene, world: LAB, steps, track, frame_rate: `${RATE}/1`, read: [CAR] });
    const [crash, swing] = ask([bake(crashed, CRASHED.repaired, crashedTrack()), bake(hung, HUNG, [])]);
    const hits = rowsOf(crash!, 'the drawn crashes').filter((r) => r.kind === 'hit' && [r.a, r.raw['b']].includes(WALL));
    expect(hits.map((h) => h.step > CRASHED.before && h.step < CRASHED.dented), 'three hits fall between the first still and the second').toEqual([true, true, true]);
    expect(givesOf(swing!, 'the drawn door').map((g) => g.a), 'the drawn door\'s latch gives once').toEqual([HINGE]);

    const out = dir();
    const shot = (doc: string, step: number, track: JsonObject[]): JsonObject => ({
      ...view3d({ doc, files: [], fps: FPS, from: (step * FPS) / RATE, frames: 1, size: [960, 640], look: SHOW_LOOK, capture: 'every', targets: ['final'] }), tracks: { [LAB]: track },
    });
    const crashedDoc = writeDoc(out, forGpu(crashed, 'crashed-5993'));
    const hungDoc = writeDoc(out, forGpu(hung, 'hung-5993'));
    const steps = [CRASHED.before, CRASHED.dented, CRASHED.repaired, HUNG];
    const readings = readAll(gpu(), out, steps.map((step, k) => (k < 3 ? shot(crashedDoc, step, crashedTrack()) : shot(hungDoc, step, []))));
    none(readings.flatMap((r, k) => refusal(r, NAMES[k]!)), 'the check run draws its pictures');
    const png = (r: Reading, frame: number, what: string): Buffer => {
      const f = frameOf(r, frame, what);
      if (typeof f === 'string') return expect.fail(f);
      const hash = str(f.raw['final'], `${what}: its final target`);
      const bytes = readFileSync(join(out, `${hash}.png`));
      expect(sha256(bytes), `${what}: its PNG hashes to its name`).toBe(hash);
      return bytes;
    };
    mkdirSync(SHOTS, { recursive: true });
    const hashes: Record<string, string> = {};
    NAMES.forEach((name, k) => {
      const bytes = png(readings[k]!, (steps[k]! * FPS) / RATE, name);
      writeFileSync(join(SHOTS, name), bytes);
      hashes[name] = sha256(bytes);
    });
    const listed = NAMES.map((n) => `  docs/evidence/5993/${n}  ${hashes[n]}`).join('\n');
    console.log(`${AC[6]}: the check run's pictures:\n${listed}`);

    if (!existsSync(TASTE)) inconclusive(`no taste call is recorded: attach these to the PR, show them to the owner\n${listed}\nand record the answer in tests/acceptance/5993/TASTE.json`);
    const call = JSON.parse(readFileSync(TASTE, 'utf8')) as JsonValue;
    expect(isObject(call), 'TASTE.json is an object').toBe(true);
    const c = call as JsonObject;
    expect(c['issue'], 'TASTE.json: issue').toBe(5993);
    expect(c['criterion'], 'TASTE.json: criterion').toBe(CRITERION);
    expect(['looks_right', 'looks_wrong'], 'TASTE.json: verdict').toContain(c['verdict']);
    expect(typeof c['who'] === 'string' && c['who'].trim() !== '', 'TASTE.json: who made the call').toBe(true);
    expect(typeof c['when'] === 'string' && !Number.isNaN(Date.parse(c['when'])), 'TASTE.json: when, an ISO 8601 time').toBe(true);
    const recorded = (isObject(c['screenshots']) ? c['screenshots'] : {}) as Record<string, JsonValue>;
    expect(Object.keys(recorded).sort(), 'TASTE.json names the four stills').toEqual([...NAMES].sort());
    const other = NAMES.filter((n) => recorded[n] !== hashes[n]);
    if (other.length) inconclusive(`the recorded call was made on other pictures than this run's: ${other.join(', ')}; this run's are written for a new call`);
    if (c['verdict'] === 'looks_wrong') expect.fail(`the taste call (${String(c['who'])}, ${String(c['when'])}) says they don't look right`);
  }, TIMEOUT);
});
