import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { decodePng, encodeApng } from '../467/helpers.ts';
import { SHOW_LOOK } from '../428/helpers.ts';
import { REPO, sha256 } from '../526/gpu/helpers.ts';
import { matrixOf } from '../526-redraft-b/helpers.ts';
import {
  TIMEOUT, drawAll, evalReplies, frameAt, inconclusive, isObject, issuesIn, putEvidence, requireMetal, useBin, useDir, writeAsset, writeJson, type Frame, type JsonObject, type JsonValue,
} from '../926/phase/helpers.ts';
import { STEPS, brainProgram } from './brain.ts';
import { JUMP_APEX_S, PUNCH_S, statefulPerson } from './character.ts';
import { FPS, ITEM, SIZE, statesDoc } from './scene.ts';

const AC7 = 'AC7 #1059.d4e3c62b';
const CRITERION = '#1059.d4e3c62b';
const OUT = join(REPO, 'target', 'acceptance', '1059-redraft-6525');
const TASTE = join(REPO, 'tests', 'acceptance', '1059-redraft-6525', 'TASTE.json');
const STILLS: [string, number][] = [
  ['idle.png', 90],
  ['walk.png', 170],
  ['run.png', 290],
  ['jump.png', STEPS.jump + Math.round(JUMP_APEX_S * FPS)],
  ['attack.png', STEPS.attack + Math.round(PUNCH_S * FPS)],
];
const RECORDING = 'states.apng';
const RECORDING_FPS = 30;
const RECORDED = Array.from({ length: (STEPS.end * RECORDING_FPS) / FPS }, (_, i) => (i * FPS) / RECORDING_FPS);
const NAMES = [...STILLS.map(([n]) => n), RECORDING];
const BONES = ['hips', 'chest', 'hand_r'] as const;
const worldPath = (bone: string): string => `items/${ITEM}#${bone}/world`;

const person = statefulPerson();
const brain = brainProgram();
const gpu = useBin('deep-gpu');
const show = useBin('deep-show');
const dir = useDir();

function boneAt(f: Frame, bone: (typeof BONES)[number], what: string): { y: number; z: number } {
  const m = matrixOf(f.values[worldPath(bone)]);
  expect(m, `${what}: frame ${f.frame} reads ${worldPath(bone)} as a 4 × 4 matrix`).not.toBeNull();
  return { y: m![13]!, z: m![14]! };
}

describe(`${AC7} one skinned person through the state table: the screenshots, the recording and the one taste call on them`, () => {
  it(`${AC7} the check run writes the idle, walk, run, jump and attack states of one skinned person and a recording of the state changes and the blends from the renderer's own output, and the recorded call on exactly those says they look right; with none the run is INCONCLUSIVE, never PASS`, () => {
    requireMetal();
    const evidence = dir();
    const shared = { glb: putEvidence(evidence, person), program: putEvidence(evidence, brain) };
    const [presented] = evalReplies(show(), evidence, statesDoc(shared, false), []);
    const errors = issuesIn(presented!).filter((i) => i['severity'] === 'error');
    expect(errors, `deep_show checks the state table's document with no error: ${JSON.stringify(errors).slice(0, 2000)}`).toEqual([]);

    const out = dir();
    const files = [writeAsset(out, person), writeAsset(out, brain)];
    const doc = writeJson(out, 'states', statesDoc(shared, true));
    const capture = [...new Set([...RECORDED, ...STILLS.map(([, n]) => n)])].sort((a, b) => a - b);
    const [drawn] = drawAll(gpu(), out, [{
      call: 'view3d', doc, look: SHOW_LOOK, size: SIZE, fps: FPS, from: 0, frames: STEPS.end, capture, targets: ['final'],
      assets: Object.fromEntries(files.map((f) => [f.sha, f.path])), evaluate: BONES.map(worldPath),
    } as JsonObject]);
    const at = (n: number): Frame => frameAt(drawn!, n, 'the state table');
    const idle = { hips: boneAt(at(STILLS[0]![1]), 'hips', 'idle'), chest: boneAt(at(STILLS[0]![1]), 'chest', 'idle'), hand: boneAt(at(STILLS[0]![1]), 'hand_r', 'idle') };
    const jump = boneAt(at(STILLS[3]![1]), 'hips', 'jump');
    const attack = { chest: boneAt(at(STILLS[4]![1]), 'chest', 'attack'), hand: boneAt(at(STILLS[4]![1]), 'hand_r', 'attack') };
    expect(jump.y - idle.hips.y, `the jump still's hips stand above the idle still's, m`).toBeGreaterThan(0.25);
    expect(attack.hand.z - attack.chest.z, `the attack still's right hand reaches ahead of the chest, m`).toBeGreaterThan(0.4);
    expect(idle.hand.z - idle.chest.z, `the idle still's right hand hangs by the chest, m`).toBeLessThan(0.2);

    const png = (n: number): Buffer => {
      const f = at(n);
      expect(f.final, `frame ${n}: its final target is written, named by its SHA-256`).toMatch(/^[0-9a-f]{64}$/);
      const bytes = readFileSync(join(out, `${f.final}.png`));
      expect(sha256(bytes), `frame ${n}'s PNG hashes to its name`).toBe(f.final);
      return bytes;
    };
    mkdirSync(OUT, { recursive: true });
    const hashes: Record<string, string> = {};
    const keep = (name: string, bytes: Buffer): void => { writeFileSync(join(OUT, name), bytes); hashes[name] = sha256(bytes); };
    for (const [name, n] of STILLS) keep(name, png(n));
    keep(RECORDING, encodeApng(RECORDED.map((n) => decodePng(png(n))), RECORDING_FPS));
    expect(new Set(STILLS.map(([n]) => hashes[n])).size, 'the five state screenshots are five different pictures').toBe(STILLS.length);
    const listed = NAMES.map((n) => `  target/acceptance/1059-redraft-6525/${n}  ${hashes[n]}`).join('\n');
    console.log(`${AC7}: written from this run's pixels:\n${listed}`);

    if (!existsSync(TASTE)) inconclusive(`no taste call is recorded: attach these to the PR, show them in the session\n${listed}\nand record the answer in tests/acceptance/1059-redraft-6525/TASTE.json`);
    const call = JSON.parse(readFileSync(TASTE, 'utf8')) as JsonValue;
    expect(isObject(call), 'TASTE.json is an object').toBe(true);
    const c = call as Record<string, JsonValue>;
    expect([c['issue'], c['criterion']], 'TASTE.json names this criterion').toEqual([1059, CRITERION]);
    expect(['looks_right', 'looks_wrong'], 'TASTE.json: verdict').toContain(c['verdict']);
    expect(String(c['who'] ?? '').trim(), 'TASTE.json: who made the call').not.toBe('');
    expect(Number.isNaN(Date.parse(String(c['when']))), 'TASTE.json: when, an ISO 8601 time').toBe(false);
    expect(c['maker'] ?? null, 'TASTE.json: maker, who made the pictures').not.toBeNull();
    const recorded = isObject(c['screenshots']) ? c['screenshots'] : {};
    expect(Object.keys(recorded).sort(), 'TASTE.json: screenshots names the five stills and the recording').toEqual([...NAMES].sort());
    const other = NAMES.filter((n) => recorded[n] !== hashes[n]);
    if (other.length) inconclusive(`the recorded call was made on other pictures than this run's: ${other.map((n) => `${n} recorded ${String(recorded[n])}, drawn ${hashes[n]}`).join('; ')}`);
    expect(c['verdict'], `the taste call (${String(c['who'])}, ${String(c['when'])}) says they don't look right: ${String(c['note'] ?? '')}`).toBe('looks_right');
  }, TIMEOUT);
});
