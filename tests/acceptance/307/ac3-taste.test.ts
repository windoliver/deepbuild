import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { HD, STREET_SIZE, closeUp, crowdItems, markAt, overview, sessionDoc, sha256, street, type JsonValue, type Size } from './fixtures.ts';
import { tasteOf } from './judge.ts';
import { CROWD, WALKERS } from './programs.ts';
import {
  AC, REPO, TIMEOUT, encodeApng, fileOf, frameOf, framesOf, inconclusive, pngBytes, programOf, putAssets, requireCycles, runGpu, useBins, useOut, view3d,
  writeJson, type Image,
} from './helpers.ts';

const ID = AC[3];
const bin = useBins(['deep-gpu']);
const out = useOut();
const EVIDENCE = join(REPO, 'docs', 'evidence', '307');
const TASTE = join(REPO, 'tests', 'acceptance', '307', 'TASTE.json');
const NAMES = ['walkers-100000.png', 'element-phase-0.5-at-2.25s.png', 'crowd.apng'] as const;
const SHOT: Size = [640, 512];
const AT = 9;
const RECORDED = Array.from({ length: 16 }, (_, k) => 32 + k);

describe(`${ID} the 100,000 cycled walkers, the element with phase 0.5 at 2.25 s, the recording of the crowd, and the one taste call on them`, () => {
  it(`${ID} the check run takes the two screenshots and the recording from the renderer's own frames, and the recorded call on exactly those says they look right; with none the run is INCONCLUSIVE, never PASS`, () => {
    const dir = out();
    requireCycles(bin('deep-gpu'), dir);
    const [walkers, crowd] = [programOf(WALKERS), programOf(CROWD)];
    const assets = { ...putAssets(dir, walkers), ...putAssets(dir, crowd) };
    const at = markAt(CROWD);
    const replies = runGpu(bin('deep-gpu'), dir, [
      view3d({ doc: writeJson(dir, 'walkers', sessionDoc('walkers', HD, crowdItems(WALKERS, walkers.sha, { camera: overview(), bands: true, lit: true }), { budget: { class: 'showpiece' } })), size: HD, fps: 4, from: AT, capture: [AT], targets: ['final'], assets }),
      view3d({ doc: writeJson(dir, 'element', sessionDoc('element', SHOT, crowdItems(CROWD, crowd.sha, { camera: closeUp(at) }))), size: SHOT, fps: 4, from: AT, capture: [AT], targets: ['final'], assets }),
      view3d({ doc: writeJson(dir, 'crowd', sessionDoc('crowd', STREET_SIZE, crowdItems(CROWD, crowd.sha, { camera: street(at[0]), lit: true }))), size: STREET_SIZE, fps: 16, from: RECORDED[0]!, frames: RECORDED.length, capture: RECORDED, targets: ['final'], assets }),
    ], `${ID} the check run`);
    const shot = (k: number, frame: number, what: string): Image => fileOf(dir, frameOf(framesOf(replies[k]!, what), frame, what), 'final', what);
    const files: Record<string, Buffer> = {
      'walkers-100000.png': pngBytes(shot(0, AT, 'the 100,000 cycled walkers at 2.25 s')),
      'element-phase-0.5-at-2.25s.png': pngBytes(shot(1, AT, 'the element with phase 0.5 at 2.25 s')),
      'crowd.apng': encodeApng(RECORDED.map((n) => shot(2, n, 'the recording of the crowd')), 16),
    };
    mkdirSync(EVIDENCE, { recursive: true });
    const hashes: Record<string, string> = {};
    for (const n of NAMES) { writeFileSync(join(EVIDENCE, n), files[n]!); hashes[n] = sha256(files[n]!); }
    const listed = NAMES.map((n) => `  ${join('docs', 'evidence', '307', n)}  ${hashes[n]}`).join('\n');
    console.log(`${ID}: the check run's screenshots and recording, from the renderer's own frames:\n${listed}`);

    let call: JsonValue | undefined;
    if (existsSync(TASTE)) {
      try { call = JSON.parse(readFileSync(TASTE, 'utf8')) as JsonValue; } catch (e) { return expect.fail(`TASTE.json is not JSON: ${(e as Error).message}`); }
    }
    const taste = tasteOf(call, hashes, ID, 307);
    if (taste.status === 'INCONCLUSIVE') inconclusive(`${taste.why}: attach these to the PR, show them in the session\n${listed}\nand record the answer in tests/acceptance/307/TASTE.json (README: The taste call)`);
    expect(taste.status, taste.why).toBe('PASS');
    console.log(`${ID}: ${taste.why}`);
  }, 2 * TIMEOUT);
});
