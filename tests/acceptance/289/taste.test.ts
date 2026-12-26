import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { SHOW_LOOK } from '../428/helpers.ts';
import { walkingPerson } from '../526-redraft-ac15/person.ts';
import { STAGE } from '../526-redraft-ac15/stage.ts';
import { AC, NO_LIMIT, REPO, TIMEOUT, atRatio, frameAt, framesOf, inconclusive, levelOf, readTaste, requireMetal, runGpu, runTool, sha256, str, useBin, useDir, writeAsset, writeJson, type JsonObject } from './helpers.ts';
import { playingDoc } from './stage.ts';

const SHOTS = join('docs', 'evidence', '289');
const TASTE = join(import.meta.dirname, 'TASTE.json');
const SIZE: [number, number] = [1280, 720];
const FPS = 30;
const FAR_RATIO = 0.005;
const AWARE_Z = -1.25;
const IGNORE_Z = 0.35;
const INSTANTS: Record<string, number> = { 'toe-off-aware-left-ignore-right.png': 88, 'mid-swing-aware-left-ignore-right.png': 94 };
const CAMERA: JsonObject = { kind: 'camera@1', params: { projection: 'perspective', position: [-9.6, 1.25, 3.65], target: [0, 0.93, 0.15], fov: 21, near: 0.1, far: 90 } };
const gpu = useBin('deep-gpu');
const dir = useDir();

describe(`${AC[7]} a walking person's far level, aware beside ignore, and the one taste call on them`, () => {
  it(`${AC[7]} the run writes the measured walking person's far level bending at knees and elbows, aware on the left and ignore on the right, at two instants of a step, and the recorded call on exactly those pictures says they look right`, () => {
    requireMetal();
    const out = dir();
    const person = walkingPerson();
    const wrote = { aware: runTool(person, atRatio(FAR_RATIO, NO_LIMIT)), ignore: runTool(person, atRatio(FAR_RATIO, NO_LIMIT, 'ignore')) };
    const files = { person: writeAsset(out, person), aware: writeAsset(out, wrote.aware.lods), ignore: writeAsset(out, wrote.ignore.lods) };
    const doc = writeJson(out, 'two-walkers', {
      ...playingDoc({
        title: 'two-walkers-289', assets: { person: files.person.sha, aware: files.aware.sha, ignore: files.ignore.sha }, clip: { asset: 'person', animation: 'walk' }, stage: { ...STAGE, cam: CAMERA },
        cast: { aware: { asset: 'aware', node: 'lod1', at: [0, 0, AWARE_Z] }, ignore: { asset: 'ignore', node: 'lod1', at: [0, 0, IGNORE_Z] } },
      }), size: SIZE,
    });
    const shots = Object.values(INSTANTS);
    const [reply] = runGpu(gpu(), out, [{ call: 'view3d', doc, look: SHOW_LOOK, size: SIZE, fps: FPS, frames: Math.max(...shots) + 1, capture: shots, targets: ['final'], assets: Object.fromEntries(Object.values(files).map((f) => [f.sha, f.path])) }]);
    const frames = framesOf(reply!, 'the two walkers');
    mkdirSync(join(REPO, SHOTS), { recursive: true });
    const hashes: Record<string, string> = {};
    for (const [name, n] of Object.entries(INSTANTS)) {
      const hash = str(frameAt(frames, n, 'the two walkers')['final'], `frame ${n}: final`);
      const png = readFileSync(join(out, `${hash}.png`));
      expect(sha256(png), `frame ${n}'s picture hashes to its name`).toBe(hash);
      writeFileSync(join(REPO, SHOTS, name), png);
      hashes[name] = hash;
    }
    for (const [skin, w] of Object.entries(wrote)) { const { rig, row } = levelOf(w); console.log(`${AC[7]}: ${skin}: ${rig.indices.length / 3} triangles, posed error ${String(row['posed_error'])} at ${String(row['worst_joint'])}, bind error ${String(row['bind_error'])}`); }
    const listed = Object.entries(hashes).map(([name, hash]) => `  ${join(SHOTS, name)}  ${hash}`).join('\n');
    console.log(`${AC[7]}: written from this run's pixels:\n${listed}`);
    if (!existsSync(TASTE)) inconclusive(`no taste call is recorded: show the owner\n${listed}\nand record the answer in tests/acceptance/289/TASTE.json`);
    readTaste(readFileSync(TASTE, 'utf8'), hashes, 289, '#289.2fe7d8fb');
  }, TIMEOUT);
});
