import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { benzeneSdf, chairsUsda, waterXyz } from './fixtures.ts';
import {
  AC, CRITERION_9, MOLECULE_TOOL, PICTURES, SCENE_TOOL, TIMEOUT, importMolecule, inconclusive, isObject, jsonOutput, mustBeDone, output, readTaste, runImport,
  sha256, show, snapshot, world, type JsonObject,
} from './helpers.ts';

const ID = AC[9];
const docId = (n: number): string => `01JB0517D${String(n).padStart(17, '0')}`;
const named = (id: string, order: string, body: JsonObject): JsonObject => ({ id, name: id, order, ...body });

function chairsDocument(doc: string, mesh: string): JsonObject {
  return {
    format: 1, id: doc, profile: 'scene', title: 'Three imported chairs', description: 'The three instanced chairs the scene import wrote, shown for the #517 taste call.',
    size: [1920, 1080], camera: 'cam', seed: 517, transport: { span: '1s', frame_rate: [60, 1] }, requires: { modules: { scene3d: '^1' } },
    items: {
      cam: named('cam', 'a0000', { kind: 'camera@1', params: { projection: 'perspective', position: [0, 1.1, 2.6], target: [0, 0.45, 0], fov: 40, near: 0.1, far: 100 } }),
      sky: named('sky', 'a0001', { kind: 'sky@1', params: { top: [0.75, 0.82, 0.92, 1], low: [0.92, 0.92, 0.9, 1], ambient_top: [0.5, 0.5, 0.55], ambient_low: [0.35, 0.33, 0.3] } }),
      key: named('key', 'a0002', { kind: 'light.sun@1', params: { illuminance: 3, color: [1, 1, 1], shadow: false }, at: { rot: [-55, -40, 0] } }),
      chairs: named('chairs', 'a0003', { kind: 'mesh.asset@1', params: { sha256: mesh, node: { scene: 0 } } }),
    },
  };
}

describe(`${ID} screenshots of the imported chairs, water and benzene, judged only by the recorded taste call`, () => {
  it(`${ID} the check run takes the three screenshots from the renderer's own output of the imports, and the recorded call on exactly these says they look right; without it the run is INCONCLUSIVE`, async () => {
    const w = await world([SCENE_TOOL, MOLECULE_TOOL]);
    const chairs = await runImport(w, SCENE_TOOL, chairsUsda(), { from: 'scene' });
    mustBeDone(chairs, 'the chairs import');
    const water = await importMolecule(w, waterXyz());
    mustBeDone(water, 'the water import');
    const benzene = await importMolecule(w, benzeneSdf());
    mustBeDone(benzene, 'the benzene import');
    const documents: Record<string, JsonObject> = {
      'chairs.png': chairsDocument(docId(1), sha256(output(w, chairs, 'mesh'))),
      'water.png': { ...jsonOutput(w, water, 'fragment'), id: docId(2) },
      'benzene.png': { ...jsonOutput(w, benzene, 'fragment'), id: docId(3) },
    };
    mkdirSync(PICTURES, { recursive: true });
    const files: Record<string, string> = {};
    for (const [name, document] of Object.entries(documents)) {
      const bytes = snapshot(w.evidence, String(document['id']), document, `the view of ${name}`);
      writeFileSync(join(PICTURES, name), bytes);
      files[name] = sha256(bytes);
    }
    const listed = Object.entries(files).map(([f, h]) => `  docs/evidence/517/${f}  ${h}`).join('\n');
    const taste = readTaste();
    if (!taste) inconclusive(`no taste call is recorded: show the owner\n${listed}\nand record the call in tests/acceptance/517/molecule/TASTE.json (README: The taste call)`);
    expect(taste['issue'], 'TASTE.json: issue').toBe(517);
    expect(taste['criterion'], 'TASTE.json: criterion').toBe(CRITERION_9);
    const shots = isObject(taste['screenshots']) ? taste['screenshots'] : {};
    if (JSON.stringify(Object.entries(shots).sort()) !== JSON.stringify(Object.entries(files).sort())) inconclusive(`the recorded call is on other pictures (${show(shots)}) than this run's:\n${listed}`);
    expect(['looks_right', 'looks_wrong'], 'TASTE.json: verdict').toContain(taste['verdict']);
    expect(taste['verdict'], `the recorded taste call says they look wrong: ${String(taste['note'] ?? '')}`).toBe('looks_right');
  }, TIMEOUT);
});
