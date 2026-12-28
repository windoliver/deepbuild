import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { basename, dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { LOOK, apng, cleanBuilds, forGpu, gpu, readPng, sha256 } from '../524/helpers.ts';
import { arr, obj, scene, useFolders } from '../2014/helpers.ts';
import {
  ANCHORS, BOARD, CAPSULE, CAR_SIZE, CRITERION, DRAWN_OUTPUTS, EXIT_LEFT, GATE_NAMES, GOAL, GROUND_AT, GROUND_HALF, ISSUE, LOGIC_RATE, REGIONS, SPAN_SECONDS, STOP, WALK_SPEED, WORLD,
  townWorld, type Box3, type JsonObject, type V3,
} from './fixtures.ts';
import { TIMEOUT, logicBin, prebuild, town, walkerRun } from './helpers.ts';

prebuild(() => { logicBin(); });
cleanBuilds();
const folder = useFolders();
const HERE = dirname(fileURLToPath(import.meta.url));
const SUITE = relative(join(HERE, '..', '..', '..'), HERE);
const TASTE = join(HERE, 'TASTE.json');
const PICTURES = process.env['DEEPBUILD_EVIDENCE_DIR'] ?? join(tmpdir(), `deep-${basename(HERE)}-taste`);
const SIZE: [number, number] = [960, 540];
const FPS = 10;
const MARGIN_STEPS = 6;
const REPLAY_WITHIN = 0.25;
const KERB_OFFSET: V3 = [9, 3.5, 7];
const KERB_TARGET: V3 = [0.7, 0.8, 0];
const ABOVE: [V3, V3] = [[-25, 190, -120], [-25, 0, 60]];
const BY_THE_CAR: [V3, V3] = [[45, 22, 62], [10, 0, 24]];
const HERO_MARK = 'hero_mark';
const KART_MARK = 'kart_mark';
const BOUNDS = [`items/${HERO_MARK}/bounds`, `items/${KART_MARK}/bounds`];

function inconclusive(why: string): never {
  throw Error(`INCONCLUSIVE: ${why}; this is not a pass`);
}
const tilde = (path: string): string => (path.startsWith(homedir()) ? `~${path.slice(homedir().length)}` : path);
const plus = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const apart = (a: V3, b: V3): number => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const inBox = (p: V3, b: Box3): boolean => p.every((v, k) => v >= b.min[k]! && v <= b.max[k]!);
const paint = (color: V3): JsonObject => ({ kind: 'material@1', params: { base_color: [...color, 1], roughness: 0.9, metallic: 0 } });
function shot([position, target]: [V3, V3], title: string): JsonObject {
  const height = 2 * (CAPSULE.half_height + CAPSULE.radius);
  return scene(title, {
    cam: { kind: 'camera@1', params: { projection: 'perspective', position, target, fov: 45, near: 0.5, far: 900 } },
    sun: { kind: 'light.sun@1', params: { illuminance: 3, color: [1, 1, 1], shadow: true }, at: { rot: [-45, 35, 0] } },
    asphalt: paint([0.22, 0.22, 0.24]), red: paint([0.6, 0.05, 0.05]), cloth: paint([0.9, 0.75, 0.2]),
    ground_mark: { kind: 'mark.box@1', params: { size: GROUND_HALF.map((h) => 2 * h) }, at: { pos: GROUND_AT }, material: 'asphalt' },
    [KART_MARK]: { kind: 'mark.box@1', params: { size: CAR_SIZE }, material: 'red' },
    [HERO_MARK]: { kind: 'mark.cylinder@1', params: { size: [2 * CAPSULE.radius, height, 2 * CAPSULE.radius] }, material: 'cloth' },
  }, {
    camera: 'cam', size: SIZE, transport: { span: `${SPAN_SECONDS}s`, frame_rate: [30, 1] }, worlds: { [WORLD]: townWorld(DRAWN_OUTPUTS) },
  });
}
function centreOf(frame: JsonObject, path: string, what: string): V3 {
  const box = obj(frame['values'], `${what}: the frame's values`)[path];
  const ok = Array.isArray(box) && box.length === 2 && box.every((c) => Array.isArray(c) && c.length === 3 && c.every((v) => typeof v === 'number'));
  expect(ok, `${what}: ${path} is [[x, y, z], [x, y, z]], got ${JSON.stringify(box ?? null).slice(0, 200)}`).toBe(true);
  const [lo, hi] = box as unknown as [V3, V3];
  return [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2];
}

describe(`${CRITERION} one taste call on the check run's stills and its recordings of the walker bot's run`, () => {
  it(`${CRITERION} the check run draws the character beside the car, seated in it and back on foot after the drive, and records the walker bot's run, from the canvas's own frames, and the recorded call on exactly these says they look right; without it the run is INCONCLUSIVE, never PASS`, async () => {
    if (process.platform !== 'darwin') inconclusive('the canvas draws its frames on the reference Mac');
    const run = await walkerRun(await town());
    const boarded = run.seated.findIndex((s) => s !== 0);
    const left = run.seated.findIndex((s, k) => k > boarded && s === 0);
    expect([boarded > 0, left > boarded], `the run's ride.seated shows a board and a later leave (first seated step ${boarded}, first step back on foot ${left})`).toEqual([true, true]);

    const passed: string[] = [];
    for (let k = boarded; k < left; k++) if (passed.length < GATE_NAMES.length && inBox(run.unit[k]!, REGIONS[GATE_NAMES[passed.length]!]!)) passed.push(GATE_NAMES[passed.length]!);
    expect(passed, 'between the board and the leave the unit\'s positions pass the four gates in order').toEqual(GATE_NAMES);
    expect(inBox(run.unit[left - 1]!, STOP), `on its last seated step the unit lies in the stop region, at ${JSON.stringify(run.unit[left - 1])}`).toBe(true);
    const reached = run.unit.findIndex((p, k) => k >= left && inBox(p, GOAL));
    expect(reached, 'after the leave the unit\'s position reaches the goal').toBeGreaterThanOrEqual(left);

    const beside = boarded - 1;
    const sitting = boarded + MARGIN_STEPS;
    const onFoot = left + MARGIN_STEPS;
    const around = (step: number): number[] => run.seated.slice(step - MARGIN_STEPS, step + MARGIN_STEPS + 1);
    expect(beside, 'a step on foot comes before the board').toBeGreaterThanOrEqual(0);
    expect(run.seated[beside], 'the step the first still shows reads on foot').toBe(0);
    expect(apart(run.unit[beside]!, plus(run.kart[beside]!, EXIT_LEFT)), 'the step before it sits, the character is within reach of the left exit, by a step\'s walk at most').toBeLessThanOrEqual(BOARD.reach + WALK_SPEED / LOGIC_RATE);
    expect([around(sitting).length, around(sitting).every((s) => s !== 0)], 'every step around the second still\'s reads seated').toEqual([2 * MARGIN_STEPS + 1, true]);
    expect([around(onFoot).length, around(onFoot).every((s) => s === 0)], 'every step around the third still\'s reads on foot').toEqual([2 * MARGIN_STEPS + 1, true]);

    const stills: Record<string, number> = { 'beside.png': beside, 'seated.png': sitting, 'on-foot.png': onFoot };
    const frames = Math.min(SPAN_SECONDS * FPS, Math.floor((run.steps * FPS) / LOGIC_RATE));
    expect(frames, 'the recordings run past the step the goal is reached').toBeGreaterThan((reached * FPS) / LOGIC_RATE);
    const out = folder();
    const drawn = (name: string, document: JsonObject, more: JsonObject): JsonObject => {
      const path = join(out, `${name}.json`);
      writeFileSync(path, JSON.stringify(forGpu(document, name)));
      return { call: 'view3d', look: LOOK, doc: path, size: SIZE, targets: ['final'], capture: 'every', tracks: { [WORLD]: run.track }, ...more };
    };
    const names = Object.keys(stills);
    const films: Record<string, [V3, V3]> = { 'run-from-above.apng': ABOVE, 'run-by-the-car.apng': BY_THE_CAR };
    const filmNames = Object.keys(films);
    const replies = gpu(out, [
      ...names.map((n) => {
        const car = run.kart[stills[n]!]!;
        return drawn(`${n.replace('.png', '')}-${ISSUE}`, shot([plus(car, KERB_OFFSET), plus(car, KERB_TARGET)], 'Board and leave, from the kerb'), { fps: LOGIC_RATE, from: stills[n]!, frames: 1, evaluate: BOUNDS });
      }),
      ...filmNames.map((n) => drawn(`${n.replace('.apng', '')}-${ISSUE}`, shot(films[n]!, 'The walker bot\'s run'), { fps: FPS, from: 0, frames })),
    ]);
    const all = [...names, ...filmNames];
    const framesOf = replies.map((reply, k) => {
      expect(reply['code'], `${all[k]} is drawn: ${JSON.stringify(reply).slice(0, 400)}`).toBeUndefined();
      return arr(reply['frames'], `${all[k]}: the frames`).map((f) => obj(f, 'a frame'));
    });
    expect(framesOf.map((f) => f.length), 'each still is one frame and each recording holds every frame of the run').toEqual([1, 1, 1, frames, frames]);
    names.forEach((n, k) => {
      const [step, frame] = [stills[n]!, framesOf[k]![0]!];
      const car = centreOf(frame, BOUNDS[1]!, n);
      const hero = centreOf(frame, BOUNDS[0]!, n);
      expect(apart(car, run.kart[step]!), `${n}: the replay draws the car where the run has it at step ${step}`).toBeLessThanOrEqual(REPLAY_WITHIN);
      const expected = n === 'seated.png' ? plus(run.kart[step]!, ANCHORS['seat'] as unknown as V3) : run.unit[step]!;
      expect(apart(hero, expected), `${n}: the replay draws the character where the run has it at step ${step}`).toBeLessThanOrEqual(REPLAY_WITHIN);
    });
    const pngs = framesOf.map((list, k) => list.map((f, n) => readPng(out, f['final'], `${all[k]}, frame ${n}`)));
    const kept: Record<string, Buffer> = {
      ...Object.fromEntries(names.map((n, k) => [n, pngs[k]![0]!])),
      ...Object.fromEntries(filmNames.map((n, k) => [n, apng(pngs[names.length + k]!, FPS, n)])),
    };
    mkdirSync(PICTURES, { recursive: true });
    for (const [name, bytes] of Object.entries(kept)) writeFileSync(join(PICTURES, name), bytes);
    const files = Object.fromEntries(Object.entries(kept).map(([name, bytes]) => [name, sha256(bytes)]));
    const listed = Object.entries(files).map(([name, sha]) => `  ${tilde(join(PICTURES, name))}  ${sha}`).join('\n');
    console.log(`${CRITERION}: the check run's pictures:\n${listed}`);

    const record = join(SUITE, 'TASTE.json');
    if (!existsSync(TASTE)) inconclusive(`no taste call is recorded: attach these to the PR, show them in the session\n${listed}\nand record the call in ${record}`);
    const taste = JSON.parse(readFileSync(TASTE, 'utf8')) as JsonObject;
    expect([taste['issue'], taste['criterion']], `${record} names this criterion`).toEqual([ISSUE, CRITERION]);
    expect(['looks_right', 'looks_wrong'], `${record}: verdict`).toContain(taste['verdict']);
    expect(typeof taste['who'] === 'string' && taste['who'].trim() !== '', `${record}: who made the call`).toBe(true);
    expect(typeof taste['when'] === 'string' && !Number.isNaN(Date.parse(taste['when'])), `${record}: when, an ISO 8601 time`).toBe(true);
    if (JSON.stringify(Object.entries(obj(taste['files'], `${record}: files`)).sort()) !== JSON.stringify(Object.entries(files).sort())) inconclusive(`the recorded call is on other files than this run's:\n${listed}`);
    expect(taste['verdict'], `the recorded taste call: ${String(taste['note'] ?? '')}`).toBe('looks_right');
  }, 2 * TIMEOUT);
});
