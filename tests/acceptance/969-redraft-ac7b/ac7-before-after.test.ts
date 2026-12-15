import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { docId, presented, run, scenarioOf, scene, show, useShow, type JsonObject, type JsonValue } from '../2014/helpers.ts';
import { AC, REPO, TIMEOUT, inconclusive, json, plateItem, runTool, sha256 } from '../969/helpers.ts';

const bin = useShow();
const SHOTS = join(REPO, 'docs', 'evidence', '969', '969-redraft-ac7b');
const SHOTS_SHOWN = 'docs/evidence/969/969-redraft-ac7b';
const TASTE = join(REPO, 'tests', 'acceptance', '969-redraft-ac7b', 'TASTE.json');
const BEFORE = 'before.png';
const AFTER = 'after.png';

const MOUNTAIN = 'max(0.03 * (position.x + 128), 80 - 0.6 * (abs(position.x - 10) + abs(position.z + 5)) - 0.15 * abs(position.x + position.z) + 6 * abs(position.x / 23 - floor(position.x / 23) - 0.5) + 5 * abs(position.z / 17 - floor(position.z / 17) - 0.5))';
const PLATE = plateItem(MOUNTAIN, [256, 256], 1);
const CAMERA = { kind: 'camera@1', params: { projection: 'perspective', target: [0, 15, 0], orbit: { azimuth: 30, elevation: 38, distance: 420 }, fov: 40, near: 1, far: 3000 } };
const ALL_THREE_STAGES = {
  fluvial: { k: 1e-4, m: 0.5, uplift: 0, dt: 1000, steps: 50 },
  thermal: { talus: 35, rate: 0.5, steps: 30 },
  droplets: { count: 60_000, seed: 969, capacity: 4, erode: 0.3, deposit: 0.3, evaporate: 0.01, radius: 3 },
};
const LICENSE = { id: 'CC0-1.0', terms: 'Public domain dedication.', shareable: true, credit: 'Made by the #969 acceptance redraft.' };

const terrainOf = (height: JsonObject | string): JsonObject => ({ ...((PLATE['params'] as JsonObject)['terrain'] as JsonObject), height });
const sceneOf = (title: string, height: JsonObject | string, extra: JsonObject = {}): JsonObject =>
  scene(title, { ground: { kind: 'plate@1', params: { terrain: terrainOf(height) } }, cam: CAMERA }, { camera: 'cam', ...extra });

function storeInEvidence(evidence: string, bytes: Buffer): string {
  const sha = sha256(bytes);
  mkdirSync(join(evidence, sha.slice(0, 2)), { recursive: true });
  writeFileSync(join(evidence, sha.slice(0, 2), sha.slice(2)), bytes);
  return sha;
}

function frameDrawnByRenderer(evidence: string, doc: JsonObject, what: string): Buffer {
  const id = docId(969);
  const [shown, evaluated] = run(bin(), scenarioOf(evidence, [id], [show(id, doc), { call: 'eval', doc: id, t: 0, pixels: true }]));
  presented(shown!, what);
  expect(evaluated!['outcome'], `${what} is evaluated with pixels: ${JSON.stringify(evaluated).slice(0, 800)}`).toBe('evaluated');
  const sha = String(((evaluated!['snapshots'] as JsonObject[] | undefined)?.[0] ?? {})['sha256']);
  const path = join(evidence, sha.slice(0, 2), sha.slice(2));
  expect(existsSync(path), `${what}: the evidence store holds the renderer's frame ${sha}`).toBe(true);
  return readFileSync(path);
}

function makerOf(call: JsonObject): string | null {
  const m = call['maker'] as JsonObject | undefined;
  if (!m || typeof m !== 'object' || Object.keys(m).length !== 1) return null;
  if (typeof m['person'] === 'string' && m['person'].trim()) return `person ${m['person']}`;
  const a = m['agent'] as JsonObject | undefined;
  return a && typeof a === 'object' && 'model' in a && 'session' in a ? `agent ${String(a['model'])} (${String(a['session'])})` : null;
}

describe(`${AC[7]} the eroded mountain beside the same mountain before erosion, drawn by the renderer, and one taste call on them`, () => {
  it(`${AC[7]} the check run draws the mountain before erosion and after an erode job with all three stages through deep-show's own frames, writes both for the PR, and reads PASS only from one recorded taste call on exactly those two frames, INCONCLUSIVE without it`, async () => {
    const evidence = mkdtempSync(join(tmpdir(), 'deep-969-ac7b-'));
    try {
      mkdirSync(SHOTS, { recursive: true });
      const before = frameDrawnByRenderer(evidence, sceneOf('A mountain before erosion', MOUNTAIN), 'the mountain before erosion');
      writeFileSync(join(SHOTS, BEFORE), before);

      const ran = await runTool(ALL_THREE_STAGES, json(PLATE));
      expect(ran.refused, 'the erode job with all three stages runs on the mountain plate').toBeNull();
      expect(Object.keys(ran.outputs), 'the erode job writes the eroded heightmap and its receipt').toEqual(expect.arrayContaining(['height', 'receipt']));
      const range = (JSON.parse(ran.outputs['receipt']!.toString('utf8')) as JsonObject)['range'] as JsonValue;
      const heightmap = storeInEvidence(evidence, ran.outputs['height']!);
      const eroded = sceneOf('The same mountain after erosion', { heightmap: { sha256: heightmap, range } }, { assets: { eroded: { sha256: heightmap, license: LICENSE } } });
      const after = frameDrawnByRenderer(evidence, eroded, 'the eroded mountain');
      writeFileSync(join(SHOTS, AFTER), after);

      const drawn = { [BEFORE]: sha256(before), [AFTER]: sha256(after) };
      const listed = `  ${SHOTS_SHOWN}/${BEFORE}  ${drawn[BEFORE]}\n  ${SHOTS_SHOWN}/${AFTER}  ${drawn[AFTER]}`;
      console.log(`${AC[7]}: the renderer's frames, before and after erosion, to attach side by side:\n${listed}`);
      expect(drawn[AFTER], 'the eroded mountain draws another frame than the mountain before erosion').not.toBe(drawn[BEFORE]);

      if (!existsSync(TASTE)) inconclusive(`no taste call is recorded; attach and show these side by side\n${listed}\nand record the one call in tests/acceptance/969-redraft-ac7b/TASTE.json (README: The taste call)`);
      const call = JSON.parse(readFileSync(TASTE, 'utf8')) as JsonObject;
      expect([call['issue'], call['criterion']], 'TASTE.json names the issue and this criterion').toEqual([969, AC[7]]);
      expect(['looks_right', 'looks_wrong'], 'TASTE.json: verdict').toContain(call['verdict']);
      const maker = makerOf(call);
      expect(maker, 'TASTE.json: maker is {person} or {agent: {model, session}}, as the taste lane reads it').not.toBeNull();
      expect(typeof call['when'] === 'string' && !Number.isNaN(Date.parse(call['when'])), 'TASTE.json: when, an ISO 8601 time').toBe(true);
      const recorded = (call['screenshots'] ?? {}) as JsonObject;
      const same = Object.keys(recorded).length === 2 && recorded[BEFORE] === drawn[BEFORE] && recorded[AFTER] === drawn[AFTER];
      if (!same) inconclusive(`the recorded call was made on other pictures (${JSON.stringify(recorded)}) than this run's\n${listed}`);
      expect(call['verdict'], `the taste call by ${maker} on these two frames`).toBe('looks_right');
    } finally {
      rmSync(evidence, { recursive: true, force: true });
    }
  }, TIMEOUT);
});
