import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { docId, run, scenarioOf, scene, show as deepShow, useShow, type JsonObject as DocObject } from '../2014/helpers.ts';
import { ALL_STAGES, AC, REPO, RIDGES, TIMEOUT, erode, inconclusive, json, plateItem, sha256 } from './helpers.ts';

const bin = useShow();
const SHOTS = join(REPO, 'docs', 'evidence', '969');
const TASTE = join(REPO, 'tests', 'acceptance', '969', 'TASTE.json');
const NAMES = ['before.png', 'after.png'] as const;
const SIZE = [256, 256] as [number, number];
const CAMERA: DocObject = { kind: 'camera@1', params: { projection: 'perspective', target: [0, 20, 0], orbit: { azimuth: 35, elevation: 40, distance: 360 }, fov: 40, near: 0.5, far: 4000 } };
const LICENSE = { id: 'CC0-1.0', terms: 'Public domain dedication.', shareable: true, credit: 'Made by the #969 acceptance tests.' };

function store(evidence: string, bytes: Buffer): string {
  const sha = sha256(bytes);
  mkdirSync(join(evidence, sha.slice(0, 2)), { recursive: true });
  writeFileSync(join(evidence, sha.slice(0, 2), sha.slice(2)), bytes);
  return sha;
}
function pictureOf(evidence: string, reply: DocObject, what: string): Buffer {
  expect(reply['outcome'], `${what} is evaluated: ${JSON.stringify(reply).slice(0, 800)}`).toBe('evaluated');
  const sha = String(((reply['snapshots'] as DocObject[] | undefined)?.[0] ?? {})['sha256']);
  const path = join(evidence, sha.slice(0, 2), sha.slice(2));
  expect(existsSync(path), `${what}: the evidence store holds the renderer's frame ${sha}`).toBe(true);
  return readFileSync(path);
}

describe(`${AC[7]} the eroded terrain beside the same terrain before erosion, and the one taste call on them`, () => {
  it(`${AC[7]} the check run writes the renderer's pictures of the terrain before and after erosion; one recorded taste call on exactly those passes, and with none the run is INCONCLUSIVE, never PASS`, async () => {
    const plate = plateItem(RIDGES, SIZE, 1);
    const e = await erode(ALL_STAGES(60_000, { fluvial: 60, thermal: 30 }), json(plate));
    const evidence = mkdtempSync(join(tmpdir(), 'deep-969-'));
    try {
      const sha = store(evidence, e.ran.outputs['height']!);
      const terrain = (plate['params'] as DocObject)['terrain'] as DocObject;
      const before = scene('Ridges before erosion', { ground: { kind: 'plate@1', params: { terrain } }, cam: CAMERA });
      const after = { ...scene('Ridges after erosion', { ground: { kind: 'plate@1', params: { terrain: { ...terrain, height: { heightmap: { sha256: sha, range: e.receipt.range } } } } }, cam: CAMERA }), assets: { heightmap: { sha256: sha, license: LICENSE } } };
      const [B, A] = [docId(1), docId(2)];
      const replies = run(bin(), scenarioOf(evidence, [B, A], [deepShow(B, before), deepShow(A, after), { call: 'eval', doc: B, t: 0, pixels: true }, { call: 'eval', doc: A, t: 0, pixels: true }]));
      const files = { 'before.png': pictureOf(evidence, replies[2]!, 'the terrain before erosion'), 'after.png': pictureOf(evidence, replies[3]!, 'the eroded terrain') };
      mkdirSync(SHOTS, { recursive: true });
      const hashes: Record<string, string> = {};
      for (const [name, bytes] of Object.entries(files)) { writeFileSync(join(SHOTS, name), bytes); hashes[name] = sha256(bytes); }
      const listed = NAMES.map((n) => `  docs/evidence/969/${n}  ${hashes[n]}`).join('\n');
      console.log(`${AC[7]}: written from this run's frames:\n${listed}`);
      if (!existsSync(TASTE)) inconclusive(`no taste call is recorded: attach and show\n${listed}\nand record the call in tests/acceptance/969/TASTE.json (README: The taste call)`);
      const call = JSON.parse(readFileSync(TASTE, 'utf8')) as DocObject;
      expect([call['issue'], call['criterion']], 'TASTE.json: issue and criterion').toEqual([969, AC[7]]);
      expect(['looks_right', 'looks_wrong'], 'TASTE.json: verdict').toContain(call['verdict']);
      expect(typeof call['who'] === 'string' && call['who'].trim() !== '', 'TASTE.json: who made the call').toBe(true);
      expect(typeof call['when'] === 'string' && !Number.isNaN(Date.parse(call['when'])), 'TASTE.json: when, an ISO 8601 time').toBe(true);
      const recorded = (call['screenshots'] ?? {}) as Record<string, unknown>;
      const other = NAMES.filter((n) => recorded[n] !== hashes[n]);
      if (other.length) inconclusive(`the recorded call was made on other pictures than this run's: ${other.map((n) => `${n} recorded ${String(recorded[n])}, drawn ${hashes[n]}`).join('; ')}`);
      if (call['verdict'] === 'looks_wrong') expect.fail(`the taste call (${String(call['who'])}, ${String(call['when'])}) says they don't look right`);
    } finally {
      rmSync(evidence, { recursive: true, force: true });
    }
  }, TIMEOUT);
});
