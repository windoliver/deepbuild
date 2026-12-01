import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { BANNER, TERRAIN, TORUS, bannerItems, bannerShot, sessionDoc, terrainItems, terrainShot, torusItems, torusShot, type Items, type Size } from './fixtures.ts';
import {
  AC, DRAWN, FILMIC, REPO, assembled, assetOf, encodeApng, encodePng, finalOf, frameAt, framesOf, inconclusive, none, requireMetal, runGpu, sha256, useBins, useOut, view3d,
  writeJson, type Program,
} from './helpers.ts';
import { pickedAt, tasteVerdict, type JsonObject, type JsonValue, type Pixel } from './judges.ts';
import { DIG, GROWN_STEP, MANY_SPOTS } from './models.ts';
import { cloth, dig, grayScott } from './programs.ts';

const ID = AC[9];
const bin = useBins(['deep-gpu']);
const out = useOut();
const EVIDENCE = join(REPO, 'docs', 'evidence', '214');
const TASTE = join(REPO, 'tests', 'acceptance', '214', 'TASTE.json');
const STILL: Size = [960, 540];
const SMALL: Size = [480, 270];
const centreOf = (size: Size): Pixel => [size[0] / 2 + 0.5, size[1] / 2 + 0.5];
const RECORDED = Array.from({ length: 13 }, (_, k) => DIG.carveStep / 2 - 6 + k);

describe(`${ID} the dug terrain with its tunnel, the cloth banner, the Gray-Scott surface, the recording of the carve, and the one taste call on them`, () => {
  it(`${ID} the check run takes the three screenshots and the recording from the renderer's own frames, and the recorded call on exactly those says they look right; with none the run is INCONCLUSIVE, never PASS`, () => {
    requireMetal();
    const dir = out();
    const programs: Record<string, Program> = { terrain: assembled(dig()), banner: assembled(cloth()), torus: assembled(grayScott(MANY_SPOTS)) };
    const assets = Object.assign({}, ...Object.values(programs).map((p) => assetOf(dir, p))) as Record<string, string>;
    const shot = (name: string, size: Size, items: Items, more: Partial<Parameters<typeof view3d>[0]>): JsonObject =>
      view3d({ doc: writeJson(dir, name, sessionDoc(name, size, items)), size, look: FILMIC, assets, ...more });
    const still = (name: string, items: Items, frame: number): JsonObject =>
      shot(name, STILL, items, { from: frame, capture: [frame], clicks: [{ frame, at: centreOf(STILL) }] });
    const terrain = { ...terrainItems(programs['terrain']!.sha), cam: terrainShot() };
    const replies = runGpu(bin('deep-gpu'), dir, [
      still('terrain-tunnel', terrain, 180),
      still('cloth-banner', { ...bannerItems(programs['banner']!.sha), cam: bannerShot() }, 60),
      still('gray-scott', { ...torusItems(programs['torus']!.sha), cam: torusShot() }, GROWN_STEP),
      shot('terrain-carved', SMALL, terrain, { fps: 30, from: RECORDED[0]!, frames: RECORDED.length, capture: RECORDED }),
    ], 'the check run');
    const framed = (k: number, n: number, what: string): JsonObject => frameAt(framesOf(replies[k]!, what), n, what);
    const inFrame = (k: number, n: number, what: string): string | null => pickedAt(framed(k, n, what), centreOf(STILL))?.pick ?? null;
    expect(inFrame(0, 180, 'the terrain'), 'the terrain screenshot is centred on the carved chunk').toBe(`${TERRAIN}#${DIG.carvedChunk}`);
    expect(inFrame(1, 60, 'the banner'), 'the banner screenshot is centred on the banner').toBe(BANNER);
    expect(inFrame(2, GROWN_STEP, 'the Gray-Scott surface') ?? '', 'the Gray-Scott screenshot is centred on the torus').toMatch(new RegExp(`^${TORUS}#\\d$`));
    const recording = RECORDED.map((n) => finalOf(dir, framed(3, n, 'the recording of the carve'), 'the recording of the carve'));
    const files: Record<string, Buffer> = {
      'terrain-tunnel.png': encodePng(finalOf(dir, framed(0, 180, 'the terrain'), 'the terrain')),
      'cloth-banner.png': encodePng(finalOf(dir, framed(1, 60, 'the banner'), 'the banner')),
      'gray-scott.png': encodePng(finalOf(dir, framed(2, GROWN_STEP, 'the Gray-Scott surface'), 'the Gray-Scott surface')),
      'terrain-carved.apng': encodeApng(recording, 6),
    };
    mkdirSync(EVIDENCE, { recursive: true });
    const drawn: Record<string, string> = {};
    for (const [name, bytes] of Object.entries(files)) { writeFileSync(join(EVIDENCE, name), bytes); drawn[name] = sha256(bytes); }
    console.log(`${ID}: the check run's screenshots and recording, in docs/evidence/214/:\n${Object.entries(drawn).map(([name, sha]) => `  ${name}  ${sha}`).join('\n')}`);

    let call: JsonValue | undefined;
    if (existsSync(TASTE)) { try { call = JSON.parse(readFileSync(TASTE, 'utf8')) as JsonValue; } catch { call = null; } }
    const verdict = tasteVerdict(call, 214, ID, drawn);
    if (verdict.state === 'INCONCLUSIVE') inconclusive(`${verdict.why}\nattach them to the PR, show them in the session and record the answer in tests/acceptance/214/TASTE.json (README: The taste call)`);
    none(verdict.state === 'FAIL' ? [verdict.why] : [], 'the one taste call on the screenshots and the recording');
    console.log(`${ID}: ${verdict.why}`);
  }, 2 * DRAWN);
});
