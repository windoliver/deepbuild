import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { decodePng, encodeApng } from '../../419/helpers.ts';
import { SHOW_LOOK, SHOW_SKY } from '../../428/helpers.ts';
import {
  AC, HEAD, REPO, TIMEOUT, frameAt, framesOf, headDoc, inconclusive, requireMetal, runGpu, sha256, str, useBin, useDir, writeAsset, writeJson, type JsonObject,
  type JsonValue,
} from './helpers.ts';
import { TURN_S, head } from './head.ts';

const gpu = useBin('deep-gpu');
const dir = useDir();
const SHOTS = join(REPO, 'docs', 'evidence', '482');
const TASTE = join(REPO, 'tests', 'acceptance', '482', 'strands', 'TASTE.json');
const SIZE: [number, number] = [960, 720];
const FPS = 50;
const TURN_FRAMES = TURN_S * FPS + 1;
const MID = Math.round(TURN_FRAMES / 2) - 1;
const RECORDING = 'head-turn.apng';
const STILLS = ['head-cards.png', 'head-strands.png', 'head-fallbacks.png'] as const;
const NAMES = [...STILLS, RECORDING];
const SHAPE = { columns: 198, scalpRows: 40, faceRows: 61, rigidScalp: true };
const withCards = head({ ...SHAPE, cards: 120 });
const withStrands = head({ ...SHAPE, strands: { count: 50_000, points: 16 } });
const SKINNED = { face: 'skin', scalp: 'skin' };
const ITEMS: Record<string, JsonObject> = {
  sky: SHOW_SKY,
  sun: { kind: 'light.sun@1', params: { illuminance: 3, color: [1, 0.97, 0.92], shadow: true }, at: { rot: [-35, 35, 0] } },
  skin: { kind: 'material@1', params: { base_color: [0.8, 0.55, 0.45, 1], roughness: 0.5, subsurface: { weight: 1 } } },
  hair: { kind: 'material@1', params: { base_color: [0.12, 0.07, 0.04, 1], roughness: 0.3, hair: { melanin: 0.6, redness: 0.3, roughness: 0.3, azimuthal_roughness: 0.3, tilt: 2, ior: 1.55 } } },
};

describe(`${AC[8]} the screenshots, the recording and the one taste call on them`, () => {
  it(`${AC[8]} the run writes the hair cards and the strands on the skinned head, the wrap and anisotropic fallbacks and a recording of the head turning 90° from the renderer's own output, and the owner's recorded call on exactly those says they look right`, () => {
    requireMetal();
    const out = dir();
    const cards = writeAsset(out, withCards.glb); const strands = writeAsset(out, withStrands.glb);
    const call = (name: string, sha: string, path: string, strandsOn: boolean, extra: JsonObject): JsonObject => ({
      call: 'view3d', doc: writeJson(out, name, headDoc({ sha, size: SIZE, strands: strandsOn, items: ITEMS, materials: { ...SKINNED, [strandsOn ? 'hair' : 'cards']: 'hair' } })),
      look: SHOW_LOOK, size: SIZE, fps: FPS,
      capture: 'every', targets: ['final'], assets: { [sha]: path }, ...extra,
    });
    const [cardsReply, fallbackReply, turnReply] = runGpu(gpu(), out, [
      call('cards', cards.sha, cards.path, false, { from: MID, frames: 1 }),
      call('fallbacks', cards.sha, cards.path, false, { from: MID, frames: 1, rung: 'effects_off' }),
      call('turn', strands.sha, strands.path, true, { frames: TURN_FRAMES }),
    ]);
    const png = (reply: JsonObject, n: number, what: string): Buffer => {
      const hash = str(frameAt(framesOf(reply, what), n, what)['final'], `${what}: frame ${n}: final`);
      const bytes = readFileSync(join(out, `${hash}.png`));
      expect(sha256(bytes), `${what}: frame ${n}'s PNG hashes to its name`).toBe(hash);
      return bytes;
    };
    mkdirSync(SHOTS, { recursive: true });
    const hashes: Record<string, string> = {};
    const keep = (name: string, bytes: Buffer): void => { writeFileSync(join(SHOTS, name), bytes); hashes[name] = sha256(bytes); };
    keep('head-cards.png', png(cardsReply!, MID, 'the cards'));
    keep('head-strands.png', png(turnReply!, MID, 'the strands'));
    keep('head-fallbacks.png', png(fallbackReply!, MID, 'the fallbacks'));
    keep(RECORDING, encodeApng(Array.from({ length: TURN_FRAMES }, (_, n) => decodePng(png(turnReply!, n, 'the turn'))), FPS));
    const listed = NAMES.map((n) => `  docs/evidence/482/${n}  ${hashes[n]}`).join('\n');
    console.log(`${AC[8]}: written from this run's pixels (${HEAD} at t = ${(MID / FPS).toFixed(2)} s; the recording ${TURN_FRAMES} frames at ${FPS} fps):\n${listed}`);
    if (!existsSync(TASTE)) inconclusive(`no taste call is recorded: show the owner\n${listed}\nand record the answer in tests/acceptance/482/strands/TASTE.json`);
    const c = JSON.parse(readFileSync(TASTE, 'utf8')) as Record<string, JsonValue>;
    expect(c['issue'], 'TASTE.json: issue').toBe(482);
    expect(c['criterion'], 'TASTE.json: criterion').toBe('#482.78ff641a');
    expect(['looks_right', 'looks_wrong'], 'TASTE.json: verdict').toContain(c['verdict']);
    expect(typeof c['who'] === 'string' && c['who'].trim() !== '', 'TASTE.json: who made the call').toBe(true);
    expect(typeof c['when'] === 'string' && !Number.isNaN(Date.parse(c['when'])), 'TASTE.json: when, an ISO 8601 time').toBe(true);
    const recorded = (c['screenshots'] ?? {}) as Record<string, JsonValue>;
    expect(Object.keys(recorded).sort(), 'TASTE.json names the three screenshots and the recording').toEqual([...NAMES].sort());
    const other = NAMES.filter((n) => recorded[n] !== hashes[n]);
    if (other.length) inconclusive(`the recorded call was made on other pictures than this run's: ${other.map((n) => `${n} recorded ${String(recorded[n])}, drawn ${hashes[n]}`).join('; ')}`);
    if (c['verdict'] === 'looks_wrong') expect.fail(`the taste call (${String(c['who'])}, ${String(c['when'])}) says they don't look right`);
  }, TIMEOUT);
});
