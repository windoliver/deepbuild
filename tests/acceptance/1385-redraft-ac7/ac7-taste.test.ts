import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { camera, decodePng, encodeApng, frameFiles, hydroScene, look3d, readNamed, requireMetal, runGpu, stage, useGpu } from '../1385/gpu.ts';
import { AC, BASINS_SIZE, REPO, TIMEOUT, hydro, inconclusive, json, plateItem, sha256, twoBasins, type Hydro, type JsonObject } from '../1385/helpers.ts';

const bin = useGpu();
const SHOTS = join(REPO, 'docs', 'evidence', '1385', 'redraft-ac7');
const TASTE = join(REPO, 'tests', 'acceptance', '1385-redraft-ac7', 'TASTE.json');
const NAMES = ['network.png', 'lake.png', 'low-pass.apng'] as const;
const SHOT: [number, number] = [1280, 720];
const REC: [number, number] = [640, 360];
const SPACING = 2;
const WIDTH = { a: 72, b: 0.5 };
const NETWORK = '0.02 * position.x + 0.1 * min(min(abs(position.z), abs(position.z - max(position.x - 40, 0))), min(abs(position.z + max(position.x + 40, 0)), abs(position.z - max(position.x + 120, 0)))) + 5';
const NETWORK_SIZE: [number, number] = [400, 200];
const network = (): Buffer => json(plateItem(NETWORK, NETWORK_SIZE, SPACING));
function isMakerField(maker: unknown): boolean {
  const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
  if (!isRecord(maker) || Object.keys(maker).length !== 1) return false;
  if (typeof maker['person'] === 'string') return maker['person'].trim() !== '';
  const agent = maker['agent'];
  const named = (v: unknown): boolean => v === null || (typeof v === 'string' && v.trim() !== '');
  return isRecord(agent) && 'model' in agent && 'session' in agent && named(agent['model']) && named(agent['session']) && (agent['inputs'] === undefined || Array.isArray(agent['inputs']));
}
const along = (target: string, from: number, to: number): JsonObject =>
  ({ target, type: 'f32', keys: { k0: { t: '0s', value: from, interp: 'linear' }, k1: { t: '4s', value: to, interp: 'linear' } } });

describe(`${AC[7]} a river network and a filled lake on a plate, drawn wide enough to see, and the one taste call on them`, () => {
  it(`${AC[7]} the check run writes the renderer's pictures of a herringbone river network and the two basins' filled lakes, rivers several pixels wide by the width law, and a low pass along the basins' outlet river; one recorded taste call on exactly those passes, and with none the run is INCONCLUSIVE, never PASS`, async () => {
    requireMetal();
    const rivers = await hydro({ threshold: 0.001, width: WIDTH, freeboard: 2 }, network());
    const lakes = await hydro({ threshold: 0.002, width: WIDTH, freeboard: 2 }, twoBasins());
    const out = mkdtempSync(join(tmpdir(), 'deep-1385-ac7-'));
    try {
      const staged = (name: string, h: Hydro) => ({ bed: stage(out, `${name}-bed.png`, h.ran.outputs['bed']!), surface: stage(out, `${name}-surface.glb`, h.ran.outputs['surface']!) });
      const [n, l] = [staged('network', rivers), staged('lakes', lakes)];
      const assets = { [n.bed.sha]: n.bed.path, [n.surface.sha]: n.surface.path, [l.bed.sha]: l.bed.path, [l.surface.sha]: l.surface.path };
      const doc = (name: string, value: JsonObject): string => { const p = join(out, `${name}.json`); writeFileSync(p, JSON.stringify(value)); return p; };
      const scene = (id: string, size: [number, number], h: Hydro, s: typeof n, plate: [number, number], cam: JsonObject, extra: JsonObject = {}) =>
        hydroScene(id, size, h, { size: plate, spacing: SPACING }, s.bed.sha, s.surface.sha, cam, extra);
      const [shotN, shotL, rec] = runGpu(bin(), out, [
        { call: 'view3d', doc: doc('network', scene('river-network', SHOT, rivers, n, NETWORK_SIZE, camera([0, 400, -420], [0, 0, 10], 45))), look: look3d('network'), size: SHOT, frames: 1, capture: [0], targets: ['final'], assets },
        { call: 'view3d', doc: doc('lakes', scene('filled-lakes', SHOT, lakes, l, BASINS_SIZE, camera([20, 145, -210], [20, 8, 0], 45))), look: look3d('lakes'), size: SHOT, frames: 1, capture: [0], targets: ['final'], assets },
        {
          call: 'view3d', doc: doc('low-pass', scene('low-pass', REC, lakes, l, BASINS_SIZE, camera([140, 22, 0], [80, 9, 0], 50), { channels: { eye: along('items/cam/params/position/0', 140, -80), aim: along('items/cam/params/target/0', 80, -140) } })),
          look: look3d('low-pass'), size: REC, frames: 60, fps: 15, capture: 'every', targets: ['final'], assets,
        },
      ]);
      const recording = frameFiles(rec!, 'final', 'the low pass');
      expect(recording.length, 'the low pass holds 60 frames').toBe(60);
      const files: Record<(typeof NAMES)[number], Buffer> = {
        'network.png': readNamed(out, frameFiles(shotN!, 'final', 'the river network')[0]!, 'png'),
        'lake.png': readNamed(out, frameFiles(shotL!, 'final', 'the filled lakes')[0]!, 'png'),
        'low-pass.apng': encodeApng(recording.map((h) => decodePng(readNamed(out, h, 'png'))), 15),
      };
      mkdirSync(SHOTS, { recursive: true });
      const hashes: Record<string, string> = {};
      for (const [name, bytes] of Object.entries(files)) { writeFileSync(join(SHOTS, name), bytes); hashes[name] = sha256(bytes); }
      const listed = NAMES.map((name) => `  docs/evidence/1385/redraft-ac7/${name}  ${hashes[name]}`).join('\n');
      console.log(`${AC[7]}: written from this run's frames:\n${listed}`);
      if (!existsSync(TASTE)) inconclusive(`no taste call is recorded: attach and show\n${listed}\nand record the call in tests/acceptance/1385-redraft-ac7/TASTE.json (README: The taste call)`);
      const call = JSON.parse(readFileSync(TASTE, 'utf8')) as JsonObject;
      expect([call['issue'], call['criterion']], 'TASTE.json: issue and criterion').toEqual([1385, AC[7]]);
      expect(['looks_right', 'looks_wrong'], 'TASTE.json: verdict').toContain(call['verdict']);
      expect(typeof call['who'] === 'string' && call['who'].trim() !== '', 'TASTE.json: who made the call').toBe(true);
      expect(typeof call['when'] === 'string' && !Number.isNaN(Date.parse(call['when'])), 'TASTE.json: when, an ISO 8601 time').toBe(true);
      expect(isMakerField(call['maker']), `TASTE.json: maker is {person} or {agent: {model, session}}, as scripts/taste.mjs reads it: ${JSON.stringify(call['maker'])}`).toBe(true);
      const recorded = (call['screenshots'] ?? {}) as Record<string, unknown>;
      const other = NAMES.filter((name) => recorded[name] !== hashes[name]);
      if (other.length) inconclusive(`the recorded call was made on other pictures than this run's: ${other.map((name) => `${name} recorded ${String(recorded[name])}, drawn ${hashes[name]}`).join('; ')}`);
      if (call['verdict'] === 'looks_wrong') expect.fail(`the taste call (${String(call['who'])}, ${String(call['when'])}) says they don't look right`);
    } finally {
      rmSync(out, { recursive: true, force: true });
    }
  }, TIMEOUT);
});
