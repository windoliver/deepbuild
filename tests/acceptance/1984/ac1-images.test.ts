import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { gltfChest, imageBytes } from './formats.ts';
import { AC, TIMEOUT, brief, convert, joinRunnerTools, openWorld, sha256, startRunner, storedOutput, storedPath, validatorErrors, type JobRun, type License, type Runner, type World } from './helpers.ts';
import { fromGltfLenient, plantedDropsImages } from './stand-in.ts';

const LICENSE: License = { name: 'CC-BY-4.0', allows: ['export', 'post'] };
const IMAGE = 'textures/wood.png';
const BUFFER = 'chest.bin';
const TOOLS = { lenient: 'stand-in-convert-gltf@1.0.0', drops: 'planted-drops-images@1.0.0' } as const;

const source = gltfChest();
let rigged: Promise<{ w: World; runner: Runner }> | undefined;
function rig(): Promise<{ w: World; runner: Runner }> {
  rigged ??= (async () => {
    const w = await openWorld([
      { name: 'chest.gltf', bytes: source.gltf, license: LICENSE },
      { name: BUFFER, bytes: source.bin, license: LICENSE },
      { name: 'wood.png', bytes: source.png, license: LICENSE },
    ]);
    const runner = await startRunner(Object.values(TOOLS), { '/gltf': fromGltfLenient, '/drops': plantedDropsImages });
    await joinRunnerTools(w, runner, [{ tool: TOOLS.lenient, path: '/gltf' }, { tool: TOOLS.drops, path: '/drops' }]);
    return { w, runner };
  })();
  return rigged;
}

function failedNamingTheImageAndKeptNothing(w: World, runner: Runner, path: string, r: JobRun): void {
  expect(r.status, `the convert fails: ${brief(r)}`).toBe('failed');
  expect(r.value.check, `the job's output check convert.glb fails it: ${brief(r)}`).toBe('convert.glb');
  expect(String(r.value.reason ?? ''), 'the failure names the image the source names').toContain(IMAGE);
  expect(r.value.outputs, 'the failed convert names no output').toBeUndefined();
  const wrote = runner.wrote[path] ?? [];
  expect(wrote.length, 'the converter wrote a .glb that the check saw').toBeGreaterThan(0);
  expect(existsSync(storedPath(w, sha256(wrote[wrote.length - 1]!))), 'no asset was kept: the evidence store doesn\'t hold the .glb the converter wrote').toBe(false);
}

describe(`${AC[1]} a .gltf's images and buffers: a missing one fails the job naming it, and the job's check finds every one the source names in the output`, () => {
  it(`${AC[1]} a .gltf given its buffer and base color image as side files converts to a .glb that holds that image byte for byte`, async () => {
    const { w } = await rig();
    const r = await convert(w, TOOLS.lenient, { from: 'gltf', to: 'glb', side: [BUFFER, IMAGE] }, [
      { name: 'file', file: 'chest.gltf' }, { name: 'side', file: BUFFER }, { name: 'side', file: 'wood.png' },
    ]);
    expect(r.status, `the convert is done: ${brief(r)}`).toBe('done');
    const mesh = storedOutput(w, r, 'mesh');
    expect(await validatorErrors(mesh.bytes), 'the Khronos validator passes the .glb with no errors').toEqual([]);
    expect(imageBytes(mesh.bytes).some((b) => b.equals(source.png)), 'the .glb holds the base color image byte for byte').toBe(true);
  }, TIMEOUT);

  it(`${AC[1]} a .gltf whose base color image file is missing fails, naming the image, and writes no asset`, async () => {
    const { w, runner } = await rig();
    const r = await convert(w, TOOLS.lenient, { from: 'gltf', to: 'glb', side: [BUFFER] }, [{ name: 'file', file: 'chest.gltf' }, { name: 'side', file: BUFFER }]);
    failedNamingTheImageAndKeptNothing(w, runner, '/gltf', r);
  }, TIMEOUT);

  it(`${AC[1]} a planted converter that writes the .glb without the texture fails the job's check, naming the image, and writes no asset`, async () => {
    const { w, runner } = await rig();
    const r = await convert(w, TOOLS.drops, { from: 'gltf', to: 'glb', side: [BUFFER, IMAGE] }, [
      { name: 'file', file: 'chest.gltf' }, { name: 'side', file: BUFFER }, { name: 'side', file: 'wood.png' },
    ]);
    failedNamingTheImageAndKeptNothing(w, runner, '/drops', r);
  }, TIMEOUT);
});
