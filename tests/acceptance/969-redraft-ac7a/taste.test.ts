import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { docId, run, scenarioOf, scene, show as deepShow, useShow, type JsonObject } from '../2014/helpers.ts';
import { AC, ALL_STAGES, REPO, RIDGES, TIMEOUT, erode, inconclusive, json, plateItem, sha256 } from '../969/helpers.ts';

const bin = useShow();
const SHOTS = join(REPO, 'docs', 'evidence', '969', '969-redraft-ac7a');
const TASTE = join(REPO, 'tests', 'acceptance', '969-redraft-ac7a', 'TASTE.json');
const SIZE: [number, number] = [256, 256];
const LICENSE = { id: 'CC0-1.0', terms: 'Public domain dedication.', shareable: true, credit: 'Made by the #969 acceptance redraft.' };
const LIGHTS: Record<string, JsonObject> = {
  cam: { kind: 'camera@1', params: { projection: 'perspective', position: [250, 210, 300], target: [0, 0, 0], fov: 45, near: 1, far: 2000 } },
  sky: { kind: 'sky@1', params: { top: [0.55, 0.65, 0.8, 1], low: [0.8, 0.82, 0.85, 1], ambient_top: [0.25, 0.25, 0.25], ambient_low: [0.15, 0.15, 0.15] } },
  sun: { kind: 'light.sun@1', params: { illuminance: 4, color: [1, 1, 1], shadow: false }, at: { rot: [-30, 40, 0] } },
  earth: { kind: 'material@1', params: { base_color: [0.55, 0.48, 0.38, 1], roughness: 0.9 } },
};

function terrainScene(title: string, height: unknown, extra: JsonObject = {}): JsonObject {
  const terrain = { ...((plateItem(RIDGES, SIZE, 1)['params'] as JsonObject)['terrain'] as JsonObject), height } as JsonObject;
  return scene(title, { ...LIGHTS, ground: { kind: 'plate@1', params: { terrain }, material: 'earth' } }, { camera: 'cam', ...extra });
}

function drawn(evidence: string, document: JsonObject, what: string): Buffer {
  const doc = docId(1);
  const [, reply] = run(bin(), scenarioOf(evidence, [doc], [deepShow(doc, document), { call: 'eval', doc, t: 0, pixels: true }]));
  expect(reply!['outcome'], `${what} is drawn: ${JSON.stringify(reply).slice(0, 1500)}`).toBe('evaluated');
  const sha = String(((reply!['snapshots'] as JsonObject[] | undefined)?.[0] ?? {})['sha256']);
  const path = join(evidence, sha.slice(0, 2), sha.slice(2));
  expect(existsSync(path), `${what}: the evidence store holds the renderer's frame ${sha}`).toBe(true);
  return readFileSync(path);
}

function putInStore(evidence: string, bytes: Buffer): string {
  const sha = sha256(bytes);
  mkdirSync(join(evidence, sha.slice(0, 2)), { recursive: true });
  writeFileSync(join(evidence, sha.slice(0, 2), sha.slice(2)), bytes);
  return sha;
}

function shown(name: string, bytes: Buffer): string {
  mkdirSync(SHOTS, { recursive: true });
  writeFileSync(join(SHOTS, name), bytes);
  return sha256(bytes);
}

describe(`${AC[7]} the eroded terrain beside the same terrain before erosion, from the renderer's own frames, and one taste call on them`, () => {
  it(`${AC[7]} the check run draws the plate before erosion and the erode job's heightmap after it on the same camera, writes both frames for the PR, and passes only on one recorded taste call on exactly those frames`, async () => {
    const evidence = mkdtempSync(join(tmpdir(), 'deep-969-ac7a-'));
    try {
      const before = drawn(evidence, terrainScene('Ridges before erosion', RIDGES), 'the terrain before erosion');
      const hashes: Record<string, string> = { 'before.png': shown('before.png', before) };
      const eroded = await erode(ALL_STAGES(60_000, { fluvial: 60, thermal: 30 }), json(plateItem(RIDGES, SIZE, 1)));
      const heightmap = putInStore(evidence, eroded.ran.outputs['height']!);
      const after = drawn(evidence, terrainScene('Ridges after erosion', { heightmap: { sha256: heightmap, range: eroded.receipt.range } }, { assets: { heightmap: { sha256: heightmap, license: LICENSE } } }), 'the eroded terrain');
      hashes['after.png'] = shown('after.png', after);
      const listed = Object.entries(hashes).map(([n, h]) => `  docs/evidence/969/969-redraft-ac7a/${n}  ${h}`).join('\n');
      console.log(`${AC[7]}: this run's frames, to attach to the PR and show:\n${listed}`);
      expect(hashes['after.png'], 'the eroded terrain draws differently from the terrain before erosion').not.toBe(hashes['before.png']);
      if (!existsSync(TASTE)) inconclusive(`no taste call is recorded in tests/acceptance/969-redraft-ac7a/TASTE.json on\n${listed}`);
      const call = JSON.parse(readFileSync(TASTE, 'utf8')) as JsonObject;
      expect(call['criterion'], 'TASTE.json names the criterion').toBe(AC[7]);
      expect(['looks_right', 'looks_wrong'], 'TASTE.json: verdict').toContain(call['verdict']);
      const maker = (call['maker'] ?? {}) as JsonObject;
      expect(Object.keys(maker).length === 1 && ('person' in maker || 'agent' in maker), `TASTE.json: maker is {person} or {agent}, got ${JSON.stringify(call['maker'])}`).toBe(true);
      const recorded = (call['screenshots'] ?? {}) as Record<string, unknown>;
      const stale = Object.keys(hashes).filter((n) => recorded[n] !== hashes[n]);
      if (stale.length) inconclusive(`the recorded call is on other frames than this run's: ${stale.map((n) => `${n} recorded ${String(recorded[n])}, drawn ${hashes[n]}`).join('; ')}`);
      expect(call['verdict'], `the taste call by ${JSON.stringify(maker)} on this run's frames`).toBe('looks_right');
    } finally {
      rmSync(evidence, { recursive: true, force: true });
    }
  }, TIMEOUT);
});
