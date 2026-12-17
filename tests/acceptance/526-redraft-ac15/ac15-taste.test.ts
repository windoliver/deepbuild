import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { Vec3 } from '../1988/glb.ts';
import { decodePng, encodeApng } from '../419/helpers.ts';
import { SHOW_LOOK } from '../428/helpers.ts';
import {
  AC, PLACEMENT, REPO, TIMEOUT, frameAt, framesOf, inconclusive, obj, requireMetal, runGpu, sha256, str, useBin, useDir, walkDoc, writeAsset, writeJson, type JsonObject, type JsonValue,
} from '../526/gpu/helpers.ts';
import { CYCLE_S, SPAN_S, STANCE, cycleOf, posing, walkingPerson } from './person.ts';
import { SIZE, STAGE } from './stage.ts';

const SHOTS = join(REPO, 'docs', 'evidence', '526');
const TASTE = join(REPO, 'tests', 'acceptance', '526-redraft-ac15', 'TASTE.json');
const FPS = 30;
const FRAMES = Math.round(2 * CYCLE_S * FPS);
const POINTS: [number, string][] = [[16, 'person-heel-strike.png'], [26, 'person-mid-stance.png'], [36, 'person-toe-off.png'], [43, 'person-mid-swing.png']];
const RECORDING = 'person-walk.apng';
const NAMES = [...POINTS.map(([, n]) => n), RECORDING];
const KEYS_PER_S = 60;
const SIDES = ['l', 'r'] as const;
const person = walkingPerson();
const gpu = useBin('deep-gpu');
const dir = useDir();

const walkOnce = (doc: JsonObject): JsonObject => {
  const placements = obj(doc['placements'], 'placements');
  return { ...doc, placements: { [PLACEMENT]: { ...obj(placements[PLACEMENT], PLACEMENT), repeat: { count: 1, mode: 'wrap' } } } };
};
const bendForward = (a: Vec3, b: Vec3, c: Vec3): number => {
  const [u, v] = [[b[1] - a[1], b[2] - a[2]], [c[1] - b[1], c[2] - b[2]]] as [[number, number], [number, number]];
  return (Math.atan2(u[1] * v[0] - u[0] * v[1], u[0] * v[0] + u[1] * v[1]) * 180) / Math.PI;
};
const range = (degrees: number[]): string => `${Math.min(...degrees).toFixed(1)} to ${Math.max(...degrees).toFixed(1)} degrees`;
const alike = (a: number[], b: number[]): number => a.reduce((sum, v, i) => sum + v * b[i]!, 0) / (Math.hypot(...a) * Math.hypot(...b));

describe(`${AC[15]} a person walks past: the screenshots, the recording and the one taste call on them`, () => {
  it(`${AC[15]} the clip is a person's gait: each arm opposes its side's leg, no knee or elbow bends past straight, a planted foot neither slides a centimetre nor leaves the floor by one, and the hips travel forward at walking speed`, () => {
    const { at, soles } = posing(person);
    const poses = Array.from({ length: Math.round(SPAN_S * KEYS_PER_S) + 1 }, (_, k) => ({ t: k / KEYS_PER_S, ...at(k / KEYS_PER_S) }));
    const said: string[] = [];
    for (const side of SIDES) {
      const ahead = (tip: string, root: string): number[] => poses.map(({ bones }) => bones[`${tip}_${side}`]![2] - bones[`${root}_${side}`]![2]);
      const opposed = alike(ahead('hand', 'upper_arm'), ahead('foot', 'thigh'));
      expect(opposed, `the ${side} arm swings against the ${side} leg`).toBeLessThan(-0.8);

      const bends = (root: string, middle: string, tip: string): number[] => poses.map(({ bones }) => bendForward(bones[`${root}_${side}`]!, bones[`${middle}_${side}`]!, bones[`${tip}_${side}`]!));
      const knee = bends('thigh', 'shin', 'foot').map((b) => -b);
      const elbow = bends('upper_arm', 'forearm', 'hand');
      expect(Math.min(...knee, ...elbow), `the ${side} knee and elbow never pass straight`).toBeGreaterThan(0);
      expect(Math.max(...knee), `the ${side} knee's swing`).toBeGreaterThan(50);

      const lowest = ({ positions }: { positions: Vec3[] }): number => soles[side].reduce((low, v) => (positions[v]![1] < positions[low]![1] ? v : low));
      const planted = poses.filter(({ t }) => cycleOf(side, t) - Math.floor(cycleOf(side, t)) <= STANCE);
      const gap = Math.max(...planted.map((p) => Math.abs(p.positions[lowest(p)]![1])));
      expect(gap, `the planted ${side} foot's distance from the floor, m`).toBeLessThan(0.01);
      const slides = new Map<number, number>();
      planted.forEach((p, k) => {
        const next = planted[k + 1]; const step = Math.floor(cycleOf(side, p.t));
        if (!next || Math.floor(cycleOf(side, next.t)) !== step) return;
        const [from, to] = [p, next].map(({ positions }) => positions[lowest(p)]!) as [Vec3, Vec3];
        slides.set(step, (slides.get(step) ?? 0) + Math.hypot(to[0] - from[0], to[2] - from[2]));
      });
      const slide = Math.max(...slides.values());
      expect(slide, `the planted ${side} foot's slide over a stance, m`).toBeLessThan(0.01);
      said.push(`${side}: arm against leg ${opposed.toFixed(3)}, knee ${range(knee)}, elbow ${range(elbow)}, floor gap ${(gap * 1000).toFixed(1)} mm, slide ${(slide * 1000).toFixed(1)} mm`);
    }
    const travel = poses.map(({ bones }) => bones['hips']![2]);
    expect(travel.every((z, k) => k === 0 || z > travel[k - 1]!), 'the hips go forward at every key').toBe(true);
    const speed = (travel.at(-1)! - travel[0]!) / SPAN_S;
    expect(Math.abs(speed - 1.35), `the hips' speed, ${speed} m/s, is a walk's`).toBeLessThan(0.05);
    console.log(`${AC[15]}: the gait: ${said.join('; ')}; ${speed.toFixed(2)} m/s`);
  });

  it(`${AC[15]} the run writes the walk at four points of a cycle and a recording of two whole cycles from the renderer's own output, and the owner's recorded call on exactly those says they look right`, () => {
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
