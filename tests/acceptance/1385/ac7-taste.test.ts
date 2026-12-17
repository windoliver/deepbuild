import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { camera, decodePng, encodeApng, frameFiles, hydroScene, look3d, readNamed, requireMetal, runGpu, stage, useGpu, type V3 } from './gpu.ts';
import { AC, BASINS_SIZE, FORK_SIZE, REPO, TIMEOUT, hydro, inconclusive, params, sha256, twoBasins, unevenFork, type JsonObject } from './helpers.ts';

const bin = useGpu();
const SHOTS = join(REPO, 'docs', 'evidence', '1385');
const TASTE = join(REPO, 'tests', 'acceptance', '1385', 'TASTE.json');
const NAMES = ['network.png', 'lake.png', 'low-pass.apng'] as const;
const SHOT: [number, number] = [1280, 720];
const REC: [number, number] = [640, 360];
const along = (target: string, from: number, to: number): JsonObject =>
  ({ target, type: 'f32', keys: { k0: { t: '0s', value: from, interp: 'linear' }, k1: { t: '4s', value: to, interp: 'linear' } } });

describe(`${AC[7]} a river network and a filled lake on a plate, and the one taste call on them`, () => {
  it(`${AC[7]} the check run writes the renderer's pictures of the uneven fork's river network and the two basins' filled lakes, and a recording of a low pass over the basins; one recorded taste call on exactly those passes, and with none the run is INCONCLUSIVE, never PASS`, async () => {
    requireMetal();
    const network = await hydro(params(0.001), unevenFork());
    const lakes = await hydro(params(0.002), twoBasins());
    const out = mkdtempSync(join(tmpdir(), 'deep-1385-'));
    try {
      const staged = (name: string, h: typeof network) => ({ bed: stage(out, `${name}-bed.png`, h.ran.outputs['bed']!), surface: stage(out, `${name}-surface.glb`, h.ran.outputs['surface']!) });
      const [n, l] = [staged('network', network), staged('lakes', lakes)];
      const assets = { [n.bed.sha]: n.bed.path, [n.surface.sha]: n.surface.path, [l.bed.sha]: l.bed.path, [l.surface.sha]: l.surface.path };
      const doc = (name: string, value: JsonObject): string => { const p = join(out, `${name}.json`); writeFileSync(p, JSON.stringify(value)); return p; };
      const scene = (id: string, size: [number, number], h: typeof network, s: typeof n, plate: [number, number], cam: JsonObject, extra: JsonObject = {}) =>
        hydroScene(id, size, h, { size: plate, spacing: 2 }, s.bed.sha, s.surface.sha, cam, extra);
      const eye: V3 = [140, 18, -60];
      const [shotN, shotL, rec] = runGpu(bin(), out, [
        { call: 'view3d', doc: doc('network', scene('river-network', SHOT, network, n, FORK_SIZE, camera([-150, 90, -110], [0, 5, 0], 45))), look: look3d('network'), size: SHOT, frames: 1, capture: [0], targets: ['final'], assets },
        { call: 'view3d', doc: doc('lakes', scene('filled-lakes', SHOT, lakes, l, BASINS_SIZE, camera([-40, 60, -140], [20, 9, 0], 45))), look: look3d('lakes'), size: SHOT, frames: 1, capture: [0], targets: ['final'], assets },
        {
          call: 'view3d', doc: doc('low-pass', scene('low-pass', REC, lakes, l, BASINS_SIZE, camera(eye, [140, 9, 0], 50), { channels: { eye: along('items/cam/params/position/0', 140, -140), aim: along('items/cam/params/target/0', 140, -140) } })),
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
      const listed = NAMES.map((name) => `  docs/evidence/1385/${name}  ${hashes[name]}`).join('\n');
      console.log(`${AC[7]}: written from this run's frames:\n${listed}`);
      if (!existsSync(TASTE)) inconclusive(`no taste call is recorded: attach and show\n${listed}\nand record the call in tests/acceptance/1385/TASTE.json (README: The taste call)`);
      const call = JSON.parse(readFileSync(TASTE, 'utf8')) as JsonObject;
      expect([call['issue'], call['criterion']], 'TASTE.json: issue and criterion').toEqual([1385, AC[7]]);
      expect(['looks_right', 'looks_wrong'], 'TASTE.json: verdict').toContain(call['verdict']);
      expect(typeof call['who'] === 'string' && call['who'].trim() !== '', 'TASTE.json: who made the call').toBe(true);
      expect(typeof call['when'] === 'string' && !Number.isNaN(Date.parse(call['when'])), 'TASTE.json: when, an ISO 8601 time').toBe(true);
      const recorded = (call['screenshots'] ?? {}) as Record<string, unknown>;
      const other = NAMES.filter((name) => recorded[name] !== hashes[name]);
      if (other.length) inconclusive(`the recorded call was made on other pictures than this run's: ${other.map((name) => `${name} recorded ${String(recorded[name])}, drawn ${hashes[name]}`).join('; ')}`);
      if (call['verdict'] === 'looks_wrong') expect.fail(`the taste call (${String(call['who'])}, ${String(call['when'])}) says they don't look right`);
    } finally {
      rmSync(out, { recursive: true, force: true });
    }
  }, TIMEOUT);
});
