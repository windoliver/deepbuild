import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { decodePng, encodeApng } from '../467/helpers.ts';
import { frameAt, framesOf, look, readNamed, requireGpu, runGpu, useBins, view3d, writeJson } from '../506/helpers.ts';
import { LOOK } from '../898/helpers.ts';
import { ORBIT_S, flatDoc, orbitDoc, tiltedDoc } from './fixtures.ts';
import { AC, REPO, TIMEOUT, accepted, answers, inconclusive, obj, sha256, useDir, useRender, type JsonValue } from './helpers.ts';

const render = useRender();
const bins = useBins(['deep-gpu']);
const dir = useDir();
const OUT = join(REPO, 'target', 'acceptance', '1369');
const TASTE = join(REPO, 'tests', 'acceptance', '1369', 'TASTE.json');
const SIZE: [number, number] = [960, 540];
const RECORDING_FPS = 10;
const STILLS = [0, 25, 50, 75];
const NAMES = ['flat-map.png', 'tilted.png', ...STILLS.map((f) => `orbit-${f / RECORDING_FPS}s.png`), 'orbit.apng'];

function drawPictures(): void {
  mkdirSync(OUT, { recursive: true });
  const [flat] = answers(render(), 'raster', [{ out: join(OUT, 'flat-map.png'), doc: flatDoc(), look: LOOK, t: 0, view: { zoom: 1 } }]);
  accepted(flat, 'the flat map\'s picture');
  const store = dir();
  const [tilted] = runGpu(bins('deep-gpu'), store, [view3d({ doc: writeJson(store, 'tilted', tiltedDoc()), look: look(), size: SIZE })]);
  writeFileSync(join(OUT, 'tilted.png'), readNamed(store, frameAt(framesOf(tilted!, 'the tilted view'), 0, 'the tilted view').final, 'png', 'the tilted view'));
  const count = ORBIT_S * RECORDING_FPS;
  const [orbit] = runGpu(bins('deep-gpu'), store, [view3d({ doc: writeJson(store, 'orbit', orbitDoc()), look: look(), size: SIZE, fps: RECORDING_FPS, frames: count, capture: 'every' })]);
  const frames = framesOf(orbit!, 'the orbit');
  const pngs = Array.from({ length: count }, (_, n) => readNamed(store, frameAt(frames, n, 'the orbit').final, 'png', `the orbit's frame ${n}`));
  for (const f of STILLS) writeFileSync(join(OUT, `orbit-${f / RECORDING_FPS}s.png`), pngs[f]!);
  writeFileSync(join(OUT, 'orbit.apng'), encodeApng(pngs.map((p) => decodePng(p)), RECORDING_FPS));
}

describe(`${AC[8]} the check run's pictures and recording, and the one taste call on them`, () => {
  it(`${AC[8]} the check run draws each mark on a flat map, a tilted view and an orbit from the fixture documents, records the orbit, and the recorded call on exactly those says they look right; with none the run is INCONCLUSIVE, never PASS`, () => {
    requireGpu();
    drawPictures();
    const hashes = Object.fromEntries(NAMES.map((name) => [name, sha256(readFileSync(join(OUT, name)))]));
    const listed = NAMES.map((name) => `  target/acceptance/1369/${name}  ${hashes[name]}`).join('\n');
    console.log(`${AC[8]}: the check run's pictures:\n${listed}`);
    if (!existsSync(TASTE)) inconclusive(`no taste call is recorded: attach these to the PR, show them in the session\n${listed}\nand record the answer in tests/acceptance/1369/TASTE.json (README: The taste call)`);
    const call = obj(JSON.parse(readFileSync(TASTE, 'utf8')) as JsonValue, 'TASTE.json');
    expect([call['issue'], call['criterion']], 'TASTE.json names this criterion').toEqual([1369, '#1369.ce696299']);
    expect(['looks_right', 'looks_wrong'], 'TASTE.json: verdict').toContain(call['verdict']);
    expect(String(call['who'] ?? '').trim(), 'TASTE.json: who made the call').not.toBe('');
    expect(Number.isNaN(Date.parse(String(call['when']))), 'TASTE.json: when, an ISO 8601 time').toBe(false);
    const recorded = obj(call['screenshots'], 'TASTE.json: screenshots');
    expect(Object.keys(recorded).sort(), 'TASTE.json: screenshots names the pictures and the recording').toEqual([...NAMES].sort());
    const other = NAMES.filter((name) => recorded[name] !== hashes[name]);
    if (other.length) inconclusive(`the recorded call was made on other pictures: ${other.join(', ')} differ from this run's`);
    expect(call['verdict'], `the taste call says they don't look right: ${String(call['note'] ?? '')}`).toBe('looks_right');
  }, TIMEOUT);
});
