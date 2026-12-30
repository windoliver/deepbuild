import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { decodePng, encodeApng } from '../467/helpers.ts';
import { REPO, frameAt, framesOf, requireMetal, runGpu } from '../526/gpu/helpers.ts';
import { view3d } from '../527/placements/helpers.ts';
import { AC, FPS, TIMEOUT, drawnScene, inconclusive, isObject, useBin, useDir, type JsonValue } from './helpers.ts';
import { tour } from './programs.ts';
import { statesRigGlb } from './rig.ts';

const OUT = join(REPO, 'target', 'acceptance', '1059');
const TASTE = join(REPO, 'tests', 'acceptance', '1059', 'TASTE.json');
const STILLS = { 'idle.png': 60, 'walk.png': 200, 'run.png': 300, 'jump.png': 420, 'attack.png': 552 } as const;
const RECORDED = Array.from({ length: 150 }, (_, i) => 4 * i);
const NAMES = [...Object.keys(STILLS), 'states.apng'];
const sha256 = (b: Buffer): string => createHash('sha256').update(b).digest('hex');

describe(`${AC[7]} the check run's pictures of one skinned character's states, and the one taste call on them`, () => {
  const gpu = useBin('deep-gpu');
  const dir = useDir();

  it(`${AC[7]} the check run draws the idle, walk, run, jump and attack states and a recording of the changes and blends from the renderer's own output, and the recorded call on exactly those says they look right; with none the run is INCONCLUSIVE, never PASS`, () => {
    requireMetal();
    const out = dir();
    const d = drawnScene(out, statesRigGlb(), { title: 'One character through its states', seconds: 11, program: tour(), table: 'first', oneShot: true });
    const capture = [...new Set([...RECORDED, ...Object.values(STILLS)])].sort((a, b) => a - b);
    const [reply] = runGpu(gpu(), out, [{ ...view3d({ doc: d.doc, files: d.files, evaluate: [], frames: 601, fps: FPS }), capture }]);
    const frames = framesOf(reply!, 'the tour');
    const png = (n: number): Buffer => {
      const f = frameAt(frames, n, 'the tour');
      expect(f['final'], `frame ${n}: its final target is written, named by its SHA-256`).toMatch(/^[0-9a-f]{64}$/);
      return readFileSync(join(out, `${String(f['final'])}.png`));
    };
    const pictures: Record<string, Buffer> = {
      ...Object.fromEntries(Object.entries(STILLS).map(([name, n]) => [name, png(n)])),
      'states.apng': encodeApng(RECORDED.map((n) => decodePng(png(n))), FPS / 4),
    };
    mkdirSync(OUT, { recursive: true });
    const hashes = Object.fromEntries(NAMES.map((name) => { writeFileSync(join(OUT, name), pictures[name]!); return [name, sha256(pictures[name]!)]; }));
    const listed = NAMES.map((name) => `  target/acceptance/1059/${name}  ${hashes[name]}`).join('\n');
    console.log(`${AC[7]}: the check run's pictures:\n${listed}`);
    if (!existsSync(TASTE)) inconclusive(`no taste call is recorded: attach these to the PR, show them in the session\n${listed}\nand record the answer in tests/acceptance/1059/TASTE.json (README: The taste call)`);
    const call = JSON.parse(readFileSync(TASTE, 'utf8')) as JsonValue;
    expect(isObject(call), 'TASTE.json is an object').toBe(true);
    const c = call as Record<string, JsonValue>;
    expect([c['issue'], c['criterion']], 'TASTE.json names this criterion').toEqual([1059, '#1059.d4e3c62b']);
    expect(['looks_right', 'looks_wrong'], 'TASTE.json: verdict').toContain(c['verdict']);
    expect(String(c['who'] ?? '').trim(), 'TASTE.json: who made the call').not.toBe('');
    expect(Number.isNaN(Date.parse(String(c['when']))), 'TASTE.json: when, an ISO 8601 time').toBe(false);
    const recorded = isObject(c['screenshots']) ? c['screenshots'] : {};
    expect(Object.keys(recorded).sort(), 'TASTE.json: screenshots names the pictures').toEqual([...NAMES].sort());
    const other = NAMES.filter((name) => recorded[name] !== hashes[name]);
    if (other.length) inconclusive(`the recorded call was made on other pictures: ${other.join(', ')} differ from this run's`);
    expect(c['verdict'], `the taste call says they don't look right: ${String(c['note'] ?? '')}`).toBe('looks_right');
  }, TIMEOUT);
});
