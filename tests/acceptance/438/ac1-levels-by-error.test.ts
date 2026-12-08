import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  AC, SUITE, type GpuPlanted, type JsonObject, failsNaming, none, num, obj, readJsonFile, requireMetal, rock, rockGltf, runGpu, shown, simplifiedOf, useDir, useGpu,
} from './helpers.ts';

const ID = AC[1];
const bin = useGpu();
const dir = useDir();
const FIXTURE = obj(readJsonFile(join(SUITE, 'fixtures', 'parity', 'io', 'simplify-error-levels.scene')), 'simplify-error-levels.scene');
const MESH = obj(FIXTURE['mesh'], 'the fixture\'s mesh');
const AUTO = obj(FIXTURE['auto'], 'the fixture\'s auto');
const PLANT = obj(FIXTURE['planted_falling_level'], 'the fixture\'s planted falling level');
const GROWTH = num(AUTO['growth'], 'growth');
const MAX_ERROR = num(AUTO['max_error'], 'max_error');
const FALLS_AT = num(PLANT['falls_at'], 'falls_at');

function writeRock(out: string): string {
  const asset = join(out, 'rock.gltf');
  writeFileSync(asset, rockGltf(rock(num(MESH['depth'], 'depth'), num(MESH['bump'], 'bump'))));
  return asset;
}

function autoLevelProblems(planted?: GpuPlanted): string[] {
  const out = dir();
  const [r] = runGpu(bin(), out, [{ call: 'simplify', asset: writeRock(out), node: 0, levels: 'auto', auto: AUTO }], planted);
  const s = simplifiedOf(r!, out, 'the simplify job on the fixture');
  const problems: string[] = [];
  const least = num(FIXTURE['least_levels'], 'least_levels');
  if (s.triangles.length < least) problems.push(`the job made ${s.triangles.length} levels, fewer than ${least}`);
  if (s.lod_errors.length !== s.triangles.length) problems.push(`lod_errors has ${s.lod_errors.length} entries for ${s.triangles.length} levels`);
  if (s.triangles[0] !== num(MESH['triangles'], 'triangles') || s.lod_errors[0] !== 0) problems.push(`level 0 is ${s.triangles[0]} triangles at error ${s.lod_errors[0]}, not the input at 0`);
  for (let k = 1; k < s.triangles.length; k++) {
    if (!(s.triangles[k]! * 2 <= s.triangles[k - 1]!)) problems.push(`level ${k} keeps ${s.triangles[k]} triangles, more than half of level ${k - 1}'s ${s.triangles[k - 1]}`);
    if (!(s.lod_errors[k]! > s.lod_errors[k - 1]!)) problems.push(`level ${k}'s error ${s.lod_errors[k]} does not grow past level ${k - 1}'s ${s.lod_errors[k - 1]}`);
    if (k >= 2 && !(s.lod_errors[k]! >= GROWTH * s.lod_errors[k - 1]!)) problems.push(`level ${k}'s error ${s.lod_errors[k]} is under ${GROWTH} times level ${k - 1}'s ${s.lod_errors[k - 1]}`);
    if (!(s.lod_errors[k]! <= MAX_ERROR)) problems.push(`level ${k}'s error ${s.lod_errors[k]} passes max_error ${MAX_ERROR}`);
  }
  return problems;
}

function fallingLevelProblems(planted?: GpuPlanted): string[] {
  const out = dir();
  const call: JsonObject = { call: 'simplify', asset: writeRock(out), node: 0, levels: PLANT['levels']!, tool: PLANT['tool']! };
  const [r] = runGpu(bin(), out, [call], planted);
  const reply = r!;
  if (typeof reply['code'] !== 'string') {
    const errors = Array.isArray(reply['lod_errors']) ? reply['lod_errors'] : [];
    return [`the job emitted level ${FALLS_AT}, whose error falls below level ${FALLS_AT - 1}'s, instead of refusing it: lod_errors ${shown(errors)}, reply ${shown(reply)}`];
  }
  if (reply['level'] !== FALLS_AT) return [`the job refused (${reply['code']}) but names level ${shown(reply['level'])}, not level ${FALLS_AT}: ${shown(reply)}`];
  return [];
}

describe(`${ID} levels: auto gives growing errors and falling triangle counts; a falling level is refused`, () => {
  it(`${ID} levels: auto on parity/io/simplify-error-levels.scene gives each level at most half the triangles before it and an error at least 1.5 times the one before, within max_error`, () => {
    requireMetal();
    none(autoLevelProblems(), 'the auto levels of the fixture');
  }, 1_800_000);

  it(`${ID} the fixture's planted level whose error falls below the one before is refused, naming the level`, () => {
    requireMetal();
    none(fallingLevelProblems(), 'the planted falling level');
  }, 1_800_000);

  it(`${ID} the planted twin simplify_keeps_falling_level, which emits the falling level, fails the refusal check naming level 2`, () => {
    requireMetal();
    const twin = obj(FIXTURE['twin'], 'the fixture\'s twin');
    expect(twin['planted']).toBe('simplify_keeps_falling_level');
    failsNaming(fallingLevelProblems('simplify_keeps_falling_level'), ['level 2'], '--planted simplify_keeps_falling_level');
  }, 1_800_000);
});
