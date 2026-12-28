import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  AC, FOG_BOX, HALL, type JsonObject, type JsonValue, camera, cloudLayer, fogBoxDoc, hallDoc, inconclusive, look, only, physicalSky, readNamed, REPO,
  requireMetal, runGpu, sessionDoc, sha256, sun, toward, useDir, useGpu, view3dCall, writeJson,
} from './helpers.ts';

const ID = AC[9];
const bin = useGpu();
const dir = useDir();
const SHOTS = join(REPO, 'docs', 'evidence', '478');
const TASTE = join(REPO, 'tests', 'acceptance', '478', 'TASTE.json');
const NAMES = ['fog-box-sun.png', 'hall-spot-shafts.png', 'cloud-layer-sunset.png'] as const;
const CLOUD_SIZE: [number, number] = [640, 360];

function sunsetLayerDoc(): JsonObject {
  return sessionDoc('cloud-layer-sunset', CLOUD_SIZE, {
    cam: camera([0, 2_100, 0], [0, 1_950, 3_000], 60, { far: 40_000 }), sky: physicalSky(),
    layer: cloudLayer({ coverage: 0.6, noise: { scale: 2_000, seed: 7, drift: 5 } }), sun: sun(100_000, toward(4), { shadow: true }),
  });
}

describe(`${ID} the screenshots and the one taste call on them`, () => {
  it(`${ID} the run writes the fog box under a sun, the hall's spot light shafts and the cloud layer from the renderer's own output, and the owner's recorded call on exactly those says they look right`, () => {
    requireMetal();
    const out = dir();
    const replies = runGpu(bin(), out, [
      view3dCall({ doc: writeJson(out, 'fog-box', fogBoxDoc()), look: look('filmic', 3), size: FOG_BOX.size, targets: ['final'] }),
      view3dCall({ doc: writeJson(out, 'hall', hallDoc()), look: look('filmic', 2), size: HALL.size, targets: ['final'] }),
      view3dCall({ doc: writeJson(out, 'cloud', sunsetLayerDoc()), look: look('filmic', 14), size: CLOUD_SIZE, targets: ['final'] }),
    ]);
    mkdirSync(SHOTS, { recursive: true });
    const hashes: Record<string, string> = {};
    NAMES.forEach((name, i) => {
      const bytes = readNamed(out, only(replies[i]!, name).final, 'png', name);
      writeFileSync(join(SHOTS, name), bytes); hashes[name] = sha256(bytes);
    });
    const listed = NAMES.map((n) => `  ${join('docs', 'evidence', '478', n)}  ${hashes[n]}`).join('\n');
    console.log(`${ID}: screenshots written from this run's pixels:\n${listed}`);
    if (!existsSync(TASTE)) inconclusive(`no taste call is recorded: show the owner\n${listed}\nand record the answer in tests/acceptance/478/TASTE.json (README: The taste call)`);
    let call: JsonValue;
    try { call = JSON.parse(readFileSync(TASTE, 'utf8')) as JsonValue; } catch (e) { return expect.fail(`TASTE.json is not JSON: ${(e as Error).message}`); }
    expect(typeof call === 'object' && call !== null && !Array.isArray(call), 'TASTE.json is an object').toBe(true);
    const c = call as Record<string, JsonValue>;
    expect(c['issue'], 'TASTE.json: issue').toBe(478);
    expect(c['criterion'], 'TASTE.json: criterion').toBe('#478.cd1c9008');
    expect(['looks_right', 'looks_wrong'], 'TASTE.json: verdict').toContain(c['verdict']);
    expect(typeof c['who'] === 'string' && c['who'].trim() !== '', 'TASTE.json: who made the call').toBe(true);
    expect(typeof c['when'] === 'string' && !Number.isNaN(Date.parse(c['when'])), 'TASTE.json: when, an ISO 8601 time').toBe(true);
    const shots = c['screenshots'];
    expect(typeof shots === 'object' && shots !== null && !Array.isArray(shots), 'TASTE.json: screenshots, by name').toBe(true);
    const recorded = shots as Record<string, JsonValue>;
    expect(Object.keys(recorded).sort(), 'TASTE.json names the three screenshots').toEqual([...NAMES].sort());
    const other = NAMES.filter((n) => recorded[n] !== hashes[n]);
    if (other.length) inconclusive(`the recorded call (${String(c['who'])}, ${String(c['when'])}) was made on other pictures than this run's: ${other.map((n) => `${n} recorded ${String(recorded[n])}, drawn ${hashes[n]}`).join('; ')}`);
    if (c['verdict'] === 'looks_wrong') expect.fail(`the owner's taste call (${String(c['who'])}, ${String(c['when'])}) says they don't look right${typeof c['note'] === 'string' ? `: ${c['note']}` : ''}`);
    console.log(`${ID}: taste call recorded by ${String(c['who'])} at ${String(c['when'])}: looks right`);
  }, 3_600_000);
});
