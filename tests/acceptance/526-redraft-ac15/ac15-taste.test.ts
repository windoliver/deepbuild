import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { Matrix, Vec3 } from '../1988/glb.ts';
import { decodePng, encodeApng } from '../419/helpers.ts';
import { SHOW_LOOK } from '../428/helpers.ts';
import {
  AC, PLACEMENT, REPO, TIMEOUT, frameAt, framesOf, inconclusive, none, obj, requireMetal, runGpu, sha256, str, useBin, useDir, walkDoc, writeAsset, writeJson, type JsonObject, type JsonValue,
} from '../526/gpu/helpers.ts';
import { SIDES, type Side } from './body.ts';
import { armOf, legFaults, legOf } from './check.ts';
import { CYCLE_S, GAIT, TOE_OFF, phaseOf } from './gait.ts';
import { RIGHT_STRIKE_S, SPAN_S, keyTimes, posing, strideAt, walkingPerson } from './person.ts';
import { SIZE, STAGE } from './stage.ts';

const SHOTS = join(REPO, 'docs', 'evidence', '526');
const TASTE = join(REPO, 'tests', 'acceptance', '526-redraft-ac15', 'TASTE.json');
const FPS = 30;
const FRAMES = Math.round(SPAN_S * FPS);
const POINTS: [number, string][] = [[69, 'person-heel-strike.png'], [79, 'person-mid-stance.png'], [88, 'person-toe-off.png'], [94, 'person-mid-swing.png']];
const RECORDING = 'person-walk.apng';
const NAMES = [...POINTS.map(([, n]) => n), RECORDING];
const STRIKE: Record<Side, number> = { r: RIGHT_STRIKE_S, l: RIGHT_STRIKE_S + CYCLE_S / 2 };
const NAMED = { r: 'right', l: 'left' } as const;
const person = walkingPerson();
const gpu = useBin('deep-gpu');
const dir = useDir();

const walkOnce = (doc: JsonObject): JsonObject => {
  const placements = obj(doc['placements'], 'placements');
  return { ...doc, placements: { [PLACEMENT]: { ...obj(placements[PLACEMENT], PLACEMENT), repeat: { count: 1, mode: 'wrap' } } } };
};
const peak = (values: number[]): number => values.indexOf(Math.max(...values));

describe(`${AC[15]} a person walks past: the screenshots, the recording and the one taste call on them`, () => {
  it(`${AC[15]} the clip is a measured person's gait: each leg follows the measured mean of 24 adults, no knee bends past straight, each arm follows the captured swing with its elbow peaking after its shoulder, a planted foot neither slides a centimetre nor leaves the floor by one, and the hips go forward at walking speed`, () => {
    const { at, rest } = posing(person);
    const bonesAt = (t: number): Record<string, Matrix> => at(t).bones;
    none(legFaults({ bonesAt, strike: STRIKE, cycle: CYCLE_S }), 'the legs against the measured means');
    const keys = keyTimes.map((t) => ({ t, ...at(t) }));
    const said: string[] = [];
    for (const side of SIDES) {
      const straightest = Math.min(...keys.map(({ bones }) => legOf(bones, side).knee));
      expect(straightest, `the ${side} knee's least bend, degrees`).toBeGreaterThan(-1);

      const captured = GAIT.captured as Record<string, number[]>;
      const read = (what: string): number[] => captured[`${NAMED[side]}_${what}`]!;
      captured['percent']!.forEach((percent, i) => {
        const got = armOf(bonesAt(STRIKE.r + (percent / 100) * CYCLE_S), side);
        for (const [what, gap] of [['forward', got.forward - read('arm_forward')[i]!], ['outward', got.out - read('arm_out')[i]!], ['elbow', got.elbow - read('elbow')[i]!]] as const) expect(Math.abs(gap), `the ${side} arm's ${what} at ${percent}% against the capture, degrees`).toBeLessThan(6);
      });
      const swing = Array.from({ length: 100 }, (_, k) => armOf(bonesAt(STRIKE[side] + (k / 100) * CYCLE_S), side));
      const after = peak(swing.map((a) => a.elbow)) - peak(swing.map((a) => a.forward));
      expect(after, `the ${side} elbow's peak after its shoulder's, percent of a cycle`).toBeGreaterThan(0);
      expect(after, `the ${side} elbow's peak after its shoulder's, percent of a cycle`).toBeLessThan(15);

      const sole = rest.flatMap((p, v) => (p[1]! < 0.02 && p[0]! > 0 === (side === 'l') ? [v] : []));
      const planted = keys.filter(({ t }) => phaseOf(side, strideAt(t)) <= TOE_OFF).map((k) => ({ t: k.t, points: k.placed(sole) }));
      const lowest = (points: Vec3[]): number => points.reduce((low, p, v) => (p[1] < points[low]![1] ? v : low), 0);
      const gap = Math.max(...planted.map(({ points }) => Math.abs(points[lowest(points)]![1])));
      expect(gap, `the planted ${side} foot's distance from the floor, m`).toBeLessThan(0.01);
      const slides: number[] = [0];
      planted.forEach(({ t, points }, k) => {
        const next = planted[k + 1];
        if (!next || next.t - t > 0.02) { slides.push(0); return; }
        const [from, to] = [points, next.points].map((p) => p[lowest(points)]!) as [Vec3, Vec3];
        slides[slides.length - 1]! += Math.hypot(to[0] - from[0], to[2] - from[2]);
      });
      expect(Math.max(...slides), `the planted ${side} foot's slide over a stance, m`).toBeLessThan(0.01);
      said.push(`${side}: straightest knee ${straightest.toFixed(1)} degrees, elbow ${after}% after the shoulder, floor gap ${(gap * 1000).toFixed(1)} mm, slide ${(Math.max(...slides) * 1000).toFixed(1)} mm`);
    }
    const travel = keys.map(({ bones }) => bones['hips']![14]!);
    expect(travel.every((z, k) => k === 0 || z > travel[k - 1]!), 'the hips go forward at every key').toBe(true);
    const speed = (travel.at(-1)! - travel[0]!) / SPAN_S;
    expect(Math.abs(speed - 1.3), `the hips' speed, ${speed} m/s, is a walk's`).toBeLessThan(0.1);
    console.log(`${AC[15]}: the gait: ${said.join('; ')}; ${speed.toFixed(2)} m/s`);
  });

  it(`${AC[15]} the run writes the walk at four points of a cycle and a recording of the person crossing the whole frame from the renderer's own output, and the owner's recorded call on exactly those says they look right`, () => {
    requireMetal();
    const out = dir();
    const asset = writeAsset(out, person);
    const doc = writeJson(out, 'show', walkOnce(walkDoc({ sha: asset.sha, size: SIZE, animation: 'walk', items: STAGE })));
    const [reply] = runGpu(gpu(), out, [{ call: 'view3d', doc, look: SHOW_LOOK, size: SIZE, fps: FPS, frames: FRAMES, capture: 'every', targets: ['final'], assets: { [asset.sha]: asset.path } }]);
    const frames = framesOf(reply!, 'the walk');
    const png = (n: number): Buffer => {
      const hash = str(frameAt(frames, n, 'the walk')['final'], `frame ${n}: final`);
      const bytes = readFileSync(join(out, `${hash}.png`));
      expect(sha256(bytes), `frame ${n}'s PNG hashes to its name`).toBe(hash);
      return bytes;
    };
    mkdirSync(SHOTS, { recursive: true });
    const hashes: Record<string, string> = {};
    const keep = (name: string, bytes: Buffer): void => { writeFileSync(join(SHOTS, name), bytes); hashes[name] = sha256(bytes); };
    for (const [n, name] of POINTS) keep(name, png(n));
    keep(RECORDING, encodeApng(Array.from({ length: FRAMES }, (_, n) => decodePng(png(n))), FPS));
    const listed = NAMES.map((n) => `  docs/evidence/526/${n}  ${hashes[n]}`).join('\n');
    console.log(`${AC[15]}: written from this run's pixels:\n${listed}`);
    if (!existsSync(TASTE)) inconclusive(`no taste call is recorded: show the owner\n${listed}\nand record the answer in tests/acceptance/526-redraft-ac15/TASTE.json`);
    const c = JSON.parse(readFileSync(TASTE, 'utf8')) as Record<string, JsonValue>;
    expect(c['issue'], 'TASTE.json: issue').toBe(526);
    expect(c['criterion'], 'TASTE.json: criterion').toBe('#526.f9e932b6');
    expect(['looks_right', 'looks_wrong'], 'TASTE.json: verdict').toContain(c['verdict']);
    expect(typeof c['who'] === 'string' && c['who'].trim() !== '', 'TASTE.json: who made the call').toBe(true);
    expect(typeof c['when'] === 'string' && !Number.isNaN(Date.parse(c['when'])), 'TASTE.json: when, an ISO 8601 time').toBe(true);
    const recorded = (c['screenshots'] ?? {}) as Record<string, JsonValue>;
    expect(Object.keys(recorded).sort(), 'TASTE.json names the four screenshots and the recording').toEqual([...NAMES].sort());
    const other = NAMES.filter((n) => recorded[n] !== hashes[n]);
    if (other.length) inconclusive(`the recorded call was made on other pictures than this run's: ${other.map((n) => `${n} recorded ${String(recorded[n])}, drawn ${hashes[n]}`).join('; ')}`);
    if (c['verdict'] === 'looks_wrong') expect.fail(`the taste call (${String(c['who'])}, ${String(c['when'])}) says they don't look right`);
  }, TIMEOUT);
});
