import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  AC, FPS, type JsonValue, REPO, SUITE, WALL_SWEEP, cameraOnZ, encodeApng, encodePng, framesOf, inconclusive, material, mergeCall, mergedOf, oneFrame, platesDoc, readFinal,
  requireMetal, rock, rockGltf, runGpu, sessionDoc, sha256, sideBySide, sun, useDir, useGpu, view3dCall, wallAtDoc, wallSweepDoc, writeJson, writePlates,
} from './helpers.ts';

const ID = AC[5];
const bin = useGpu();
const dir = useDir();
const SHOTS = join(REPO, 'docs', 'evidence', '438');
const TASTE = join(SUITE, 'TASTE.json');
const NAMES = ['lod-proxy-sizes.png', 'collection-proxy-sizes.png', 'merge-proxy.png', 'proxy-blend.apng'] as const;
const ROCK_DISTANCES = [3, 6, 12, 24];
const WALL_DISTANCES = [8, 14, 18, 26];

function screenshots(): Record<string, string> {
  const out = dir();
  mkdirSync(SHOTS, { recursive: true });
  const hashes: Record<string, string> = {};
  const keep = (name: string, bytes: Buffer): void => { writeFileSync(join(SHOTS, name), bytes); hashes[name] = sha256(bytes); };

  const rockPath = join(out, 'rock.gltf');
  const rockBytes = rockGltf(rock(4, 0.08));
  writeFileSync(rockPath, rockBytes);
  const rockSha = sha256(rockBytes);
  keep('lod-proxy-sizes.png', encodePng(sideBySide(ROCK_DISTANCES.map((z) => {
    const doc = writeJson(out, `rock-${z}`, sessionDoc(`rock-proxy-${z}-438`, {
      cam: cameraOnZ(z), clay: material([0.7, 0.5, 0.35], 0.6), sun: sun(3),
      rock: { kind: 'mesh.asset@1', params: { sha256: rockSha, node: 0 }, at: { pos: [0, 0, 0] }, material: 'clay', lod: { bands: [{ below_px: 120, show: 'proxy', params: { ratio: 0.05, error: 0.05 } }], margin: 0.1 } },
    }));
    return readFinal(out, oneFrame(bin(), out, { doc, assets: { [rockSha]: rockPath } }), `the rock at ${z} m`);
  }))));

  const wall = mergedOf(runGpu(bin(), out, [mergeCall(writeJson(out, 'wall', wallAtDoc(8, 0)), 'wall', 'wall-merge')])[0]!, out, 'the merge job on the wall');
  keep('collection-proxy-sizes.png', encodePng(sideBySide(WALL_DISTANCES.map((z) =>
    readFinal(out, oneFrame(bin(), out, { doc: writeJson(out, `wall-${z}`, wallAtDoc(z, 0)), assets: { 'wall-merge': wall.path } }), `the wall at ${z} m`)))));

  const plates = writePlates(out);
  const assets = Object.fromEntries(Object.values(plates).map((p) => [p.sha, p.path]));
  const proxyDoc = writeJson(out, 'plates-proxy', platesDoc(plates, { below_px: 100_000, proxy: 'plates-merge', margin: 0.1 }));
  const merged = mergedOf(runGpu(bin(), out, [mergeCall(proxyDoc, 'plates', 'plates-merge')])[0]!, out, 'the merge job on the plates');
  keep('merge-proxy.png', encodePng(sideBySide([
    readFinal(out, oneFrame(bin(), out, { doc: writeJson(out, 'plates-members', platesDoc(plates, null)), assets }), 'the plates as members'),
    readFinal(out, oneFrame(bin(), out, { doc: proxyDoc, assets: { ...assets, 'plates-merge': merged.path } }), 'the plates as their merge proxy'),
  ])));

  const sweepDoc = writeJson(out, 'wall-sweep', wallSweepDoc());
  const [s] = runGpu(bin(), out, [view3dCall({ doc: sweepDoc, from: 0, frames: WALL_SWEEP.leg + 1, capture: 'every', targets: ['final'], assets: { 'wall-merge': wall.path } })]);
  keep('proxy-blend.apng', encodeApng(framesOf(s!, 'the wall moving away').map((f) => readFinal(out, f, `the wall's frame ${f.frame}`)), FPS));
  return hashes;
}

describe(`${ID} the screenshots, the recording and the one taste call on them`, () => {
  it(`${ID} the run writes a LOD proxy and a collection proxy at several projected sizes, a merge proxy and a proxy blending as the camera moves away, and the owner's recorded call on exactly those says they look right`, () => {
    requireMetal();
    const hashes = screenshots();
    const listed = NAMES.map((n) => `  ${join('docs', 'evidence', '438', n)}  ${hashes[n]}`).join('\n');
    console.log(`${ID}: screenshots and recording written from this run's pixels:\n${listed}`);
    if (!existsSync(TASTE)) inconclusive(`no taste call is recorded: show the owner\n${listed}\nand record the answer in tests/acceptance/438/TASTE.json (README: The taste call)`);
    const call = JSON.parse(readFileSync(TASTE, 'utf8')) as JsonValue;
    expect(typeof call === 'object' && call !== null && !Array.isArray(call), 'TASTE.json is an object').toBe(true);
    const c = call as Record<string, JsonValue>;
    expect(c['issue'], 'TASTE.json: issue').toBe(438);
    expect(c['criterion'], 'TASTE.json: criterion').toBe('#438.465a11ad');
    expect(['looks_right', 'looks_wrong'], 'TASTE.json: verdict').toContain(c['verdict']);
    expect(typeof c['who'] === 'string' && c['who'].trim() !== '', 'TASTE.json: who made the call').toBe(true);
    expect(typeof c['when'] === 'string' && !Number.isNaN(Date.parse(c['when'])), 'TASTE.json: when, an ISO 8601 time').toBe(true);
    const recorded = (c['screenshots'] ?? {}) as Record<string, JsonValue>;
    expect(Object.keys(recorded).sort(), 'TASTE.json names the three screenshots and the recording').toEqual([...NAMES].sort());
    const other = NAMES.filter((n) => recorded[n] !== hashes[n]);
    if (other.length) inconclusive(`the recorded call (${String(c['who'])}, ${String(c['when'])}) was made on other pictures than this run's: ${other.map((n) => `${n} recorded ${String(recorded[n])}, drawn ${hashes[n]}`).join('; ')}`);
    if (c['verdict'] === 'looks_wrong') expect.fail(`the owner's taste call (${String(c['who'])}, ${String(c['when'])}) says they don't look right`);
  }, 3_600_000);
});
