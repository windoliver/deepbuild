import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { decodePng, encodeApng } from '../../419/helpers.ts';
import { SHOW_LOOK, SHOW_SKY } from '../../428/helpers.ts';
import {
  AC, REPO, TIMEOUT, frameAt, framesOf, inconclusive, requireMetal, runGpu, sha256, str, useBin, useDir, walkDoc, writeAsset, writeJson, type JsonValue,
} from './helpers.ts';
import { walker } from './walker.ts';

const gpu = useBin('deep-gpu');
const dir = useDir();
const SHOTS = join(REPO, 'docs', 'evidence', '526');
const TASTE = join(REPO, 'tests', 'acceptance', '526', 'gpu', 'TASTE.json');
const FPS = 20;
const SIZE: [number, number] = [960, 720];
const POINTS: [number, string][] = [[0, 'walk-0.00s.png'], [5, 'walk-0.25s.png'], [10, 'walk-0.50s.png'], [15, 'walk-0.75s.png']];
const RECORDING = 'walk.apng';
const NAMES = [...POINTS.map(([, n]) => n), RECORDING];
const character = walker({ vertices: 10_000 });

describe(`${AC[15]} the screenshots, the recording and the one taste call on them`, () => {
  it(`${AC[15]} the run writes the walk at four points and a recording of a whole cycle from the renderer's own output, and the owner's recorded call on exactly those says they look right`, () => {
    requireMetal();
    const out = dir();
    const asset = writeAsset(out, character.glb);
    const sun = { kind: 'light.sun@1', params: { illuminance: 2, color: [1, 1, 1], shadow: true }, at: { rot: [-45, 30, 0] } };
    const doc = writeJson(out, 'show', walkDoc({ sha: asset.sha, size: SIZE, animation: 'walk', items: { sun, sky: SHOW_SKY } }));
    const [reply] = runGpu(gpu(), out, [{ call: 'view3d', doc, look: SHOW_LOOK, size: SIZE, fps: FPS, frames: FPS, capture: 'every', targets: ['final'], assets: { [asset.sha]: asset.path } }]);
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
    keep(RECORDING, encodeApng(Array.from({ length: FPS }, (_, n) => decodePng(png(n))), FPS));
    const listed = NAMES.map((n) => `  docs/evidence/526/${n}  ${hashes[n]}`).join('\n');
    console.log(`${AC[15]}: written from this run's pixels:\n${listed}`);
    if (!existsSync(TASTE)) inconclusive(`no taste call is recorded: show the owner\n${listed}\nand record the answer in tests/acceptance/526/gpu/TASTE.json`);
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
