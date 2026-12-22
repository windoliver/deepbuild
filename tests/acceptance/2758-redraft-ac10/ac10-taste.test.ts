import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { writeAsset } from '../526/gpu/helpers.ts';
import { drawing, look } from '../2758/fixtures.ts';
import { AC, REPO, failsNaming, finalPng, frameOf, inconclusive, isObject, none, requireMetal, runGpu, sha256, useBin, useDir, type JsonObject, type JsonValue } from '../2758/helpers.ts';
import { CAMERAS, FPS, FRAME, RIGHT_PHASE, armShadowFaults, firstDraft, person, pictureFaults, poseFaults, walkOverPool, walking, wholePersonFaults, type Through } from './thin-pool.ts';

const gpu = useBin('deep-gpu');
const dir = useDir();
const SHOTS = join(REPO, 'docs', 'evidence', '2758');
const TASTE = join(REPO, 'tests', 'acceptance', '2758-redraft-ac10', 'TASTE.json');
const PICTURES: [string, Through][] = [['person-own-eyes.png', 'cam'], ['person-onlooker.png', 'onlooker']];
const NAMES = PICTURES.map(([name]) => name);

describe(`${AC[10]} a person who walks naturally, their shadow on the ground ahead and their shape in a pond`, () => {
  it(`${AC[10]} at the moment the pictures show, the person is mid-stride as people are: each leg within 7 degrees of the measured mean, each arm within 6 of the captured swing and forward with the opposite leg, each planted shoe wholly on what it stands on and within a centimetre of its top; the shadows of their head, trunk and arms fall on the paving ahead inside both pictures, neither arm's within 3 cm of the legs'; their mirror image lies whole in the pool, all below the head through their own eyes and all of it, joined at the feet, through the second camera; and the first draft's walker fails the pose at every point of a stride`, () => {
    none(poseFaults(walking, RIGHT_PHASE), 'the pose the pictures show');
    for (const [name, through] of PICTURES) none(pictureFaults(through), name);
    none(armShadowFaults(), 'the shadow on the paving');
    none(wholePersonFaults(CAMERAS.onlooker), 'person-onlooker.png');

    const { position } = CAMERAS.cam;
    failsNaming(pictureFaults('cam', { ...CAMERAS.cam, target: [position[0], position[1], position[2] + 1] }), 'no mirror image in the pool', 'a walker looking level ahead');
    failsNaming(armShadowFaults(69, [-45, -144, 0]), "the right arm's shadow is 0.0 cm from the legs' shadow", "the first round's moment and sun");
    const draft = firstDraft();
    const tries = Array.from({ length: 100 }, (_, percent) => poseFaults(draft, percent / 100));
    for (const [percent, faults] of tries.entries()) for (const wrong of ["the left arm's reach out to its side is 73.3 degrees", "the right arm's reach out to its side is 73.3 degrees", 'not with the opposite one', "thigh's lean"]) failsNaming(faults, wrong, `the first draft's walker at ${percent}% of a stride`);
    const fewest = tries.reduce((least, faults) => (faults.length < least.length ? faults : least));
    console.log(`${AC[10]}: the first draft's walker fits a stride best at ${tries.indexOf(fewest)}%, where\n  ${fewest.join('\n  ')}`);
  });

  it(`${AC[10]} the run writes the person's shadow on the ground ahead of them and their shape in the pond, through their own camera, which leaves them out, and through a second one, from the renderer's own output, and the recorded call on exactly those says they look right`, () => {
    requireMetal();
    const out = dir();
    const asset = writeAsset(out, person);
    const shot: JsonObject = { class: 'export', targets: ['final'], look: look({ tone: 'filmic', exposure: 0, samples: 32 }), fps: FPS, from: FRAME, assets: { [asset.sha]: asset.path } };
    const replies = runGpu(gpu(), out, PICTURES.map(([, through]) => drawing(out, walkOverPool(asset.sha, through), shot)));
    mkdirSync(SHOTS, { recursive: true });
    const hashes = NAMES.map((name, i) => {
      const png = finalPng(out, frameOf(replies[i]!, name), name);
      writeFileSync(join(SHOTS, name), png);
      return sha256(png);
    });
    const listed = NAMES.map((name, i) => `  docs/evidence/2758/${name}  ${hashes[i]}`).join('\n');
    console.log(`${AC[10]}: written from this run's pixels:\n${listed}`);
    if (!existsSync(TASTE)) inconclusive(`no taste call is recorded: show the owner\n${listed}\nand record the answer in tests/acceptance/2758-redraft-ac10/TASTE.json`);
    const call = JSON.parse(readFileSync(TASTE, 'utf8')) as Record<string, JsonValue>;
    expect([call['issue'], call['criterion']], 'TASTE.json: the issue and its criterion').toEqual([2758, '#2758.268cc622']);
    expect(['looks_right', 'looks_wrong'], 'TASTE.json: verdict').toContain(call['verdict']);
    expect(typeof call['who'] === 'string' && call['who'].trim() !== '', 'TASTE.json: who made the call').toBe(true);
    expect(typeof call['when'] === 'string' && !Number.isNaN(Date.parse(call['when'])), 'TASTE.json: when, an ISO 8601 time').toBe(true);
    const recorded = isObject(call['screenshots']) ? call['screenshots'] : {};
    expect(Object.keys(recorded).sort(), 'TASTE.json names the two screenshots').toEqual([...NAMES].sort());
    const others = NAMES.filter((name, i) => recorded[name] !== hashes[i]);
    if (others.length) inconclusive(`the recorded call was made on other pictures than this run's: ${others.join(', ')}; this run's are\n${listed}`);
    if (call['verdict'] === 'looks_wrong') expect.fail(`the taste call (${String(call['who'])}, ${String(call['when'])}) says they don't look right`);
  });
});
