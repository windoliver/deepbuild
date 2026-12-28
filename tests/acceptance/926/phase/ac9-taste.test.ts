import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { decodePng, encodeApng } from '../../467/helpers.ts';
import { REPO } from '../../526/gpu/helpers.ts';
import { AC, TIMEOUT, bipedDoc, drawAll, frameAt, inconclusive, isObject, requireMetal, useBin, useDir, view3d, writeAsset, writeJson, type Frame, type JsonValue } from './helpers.ts';
import { pacerProgram } from './programs.ts';
import { FPS, bipedGlb } from './rig.ts';

const OUT = join(REPO, 'target', 'acceptance', '926');
const TASTE = join(REPO, 'tests', 'acceptance', '926', 'phase', 'TASTE.json');
const NAMES = ['blend-planted.png', 'nan-phase.png', 'blend.apng'] as const;
const SECONDS = 3;
const PLANTED_FRAME = 76;
const RECORDED = Array.from({ length: (SECONDS * FPS) / 3 }, (_, i) => 3 * i);
const NAN_FRAME = 305;
const sha256 = (b: Buffer): string => createHash('sha256').update(b).digest('hex');

describe(`${AC[9]} the check run's pictures of the blend and the NaN phase, and the one taste call on them`, () => {
  const gpu = useBin('deep-gpu');
  const dir = useDir();

  it(`${AC[9]} the check run draws the half and half blend with planted feet, the phase array holding NaN and a recording of the blend from the renderer's own output, and the recorded call on exactly those says they look right; with none the run is INCONCLUSIVE, never PASS`, () => {
    requireMetal();
    const out = dir();
    const files = [writeAsset(out, bipedGlb()), writeAsset(out, pacerProgram(false)), writeAsset(out, pacerProgram(true))];
    const blend = writeJson(out, 'blend', bipedDoc({ title: 'A walk and run blended by a logic phase', glb: files[0]!.sha, program: files[1]!.sha, seconds: SECONDS, travels: true }, true));
    const nan = writeJson(out, 'nan', bipedDoc({ title: 'A walk and run whose phase holds NaN at steps 300 to 310', glb: files[0]!.sha, program: files[2]!.sha, seconds: 6, travels: false }, true));
    const [walking, held] = drawAll(gpu(), out, [
      view3d({ doc: blend, files, frames: SECONDS * FPS, capture: [...RECORDED, PLANTED_FRAME].sort((a, b) => a - b) }),
      view3d({ doc: nan, files, from: NAN_FRAME, frames: 1, capture: [NAN_FRAME] }),
    ]);
    const png = (f: Frame, what: string): Buffer => {
      expect(f.final, `${what}: its final target is written, named by its SHA-256`).toMatch(/^[0-9a-f]{64}$/);
      return readFileSync(join(out, `${f.final}.png`));
    };
    const pictures: Record<(typeof NAMES)[number], Buffer> = {
      'blend-planted.png': png(frameAt(walking!, PLANTED_FRAME, 'the blend'), `the blend at frame ${PLANTED_FRAME}`),
      'nan-phase.png': png(frameAt(held!, NAN_FRAME, 'the NaN phase'), `the NaN phase at frame ${NAN_FRAME}`),
      'blend.apng': encodeApng(RECORDED.map((n) => decodePng(png(frameAt(walking!, n, 'the blend'), `the blend at frame ${n}`))), FPS / 3),
    };
    mkdirSync(OUT, { recursive: true });
    const hashes = Object.fromEntries(NAMES.map((name) => { writeFileSync(join(OUT, name), pictures[name]); return [name, sha256(pictures[name])]; }));
    const listed = NAMES.map((name) => `  target/acceptance/926/${name}  ${hashes[name]}`).join('\n');
    console.log(`${AC[9]}: the check run's pictures:\n${listed}`);
    if (!existsSync(TASTE)) inconclusive(`no taste call is recorded: attach these to the PR, show them in the session\n${listed}\nand record the answer in tests/acceptance/926/phase/TASTE.json (README: The taste call)`);
    const call = JSON.parse(readFileSync(TASTE, 'utf8')) as JsonValue;
    expect(isObject(call), 'TASTE.json is an object').toBe(true);
    const c = call as Record<string, JsonValue>;
    expect([c['issue'], c['criterion']], 'TASTE.json names this criterion').toEqual([926, '#926.0347e4e4']);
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
