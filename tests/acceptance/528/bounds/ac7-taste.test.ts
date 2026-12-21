import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { decodePng, encodeApng } from '../../419/helpers.ts';
import { SHOW_LOOK, SHOW_SKY } from '../../428/helpers.ts';
import { inconclusive, str } from '../../526/gpu/helpers.ts';
import { TARGETS, faceGlb } from './face.ts';
import {
  AC7, FLICKS, REPO, TIMEOUT, frameOf, framesOf, isObject, meshItem, noFailures, requireMetal, runGpu, sceneDoc, sha256, useBin, useDir, weightChannel, writeAsset, writeJson,
  type JsonObject, type JsonValue,
} from './helpers.ts';

const gpu = useBin('deep-gpu');
const dir = useDir();
const SHOTS = join(REPO, 'docs', 'evidence', '528');
const TASTE = join(REPO, 'tests', 'acceptance', '528', 'bounds', 'TASTE.json');
const SIZE: [number, number] = [960, 720];
const FPS = 20;
const FRAMES = 60;
const STACKED_FRAME = 40;
const JAW: [number, string][] = [[-0.5, 'jaw-weight-minus-0.5.png'], [0, 'jaw-weight-0.png'], [1, 'jaw-weight-1.png'], [1.5, 'jaw-weight-1.5.png']];
const STACKED = 'face-blink-smile-viseme.png';
const RECORDING = 'face-blink-smile-viseme.apng';
const NAMES = [...JAW.map(([, n]) => n), STACKED, RECORDING];
const VISEMES: JsonObject = {
  map: {
    A: { mouth_wide: 0.2 }, B: { mouth_open: 0.25, mouth_wide: 0.5 }, C: { mouth_open: 0.6 }, D: 'mouth_open',
    E: { mouth_open: 0.4, mouth_round: 0.5 }, F: 'mouth_round', G: { mouth_open: 0.15, mouth_wide: 0.3 }, H: { mouth_open: 0.5 },
  },
};
const SPOKEN: [number, string][] = [[0, 'X'], [0.35, 'B'], [0.6, 'D'], [0.95, 'F'], [1.3, 'C'], [1.8, 'D'], [2.35, 'E'], [2.7, 'X']];
const STACKED_WEIGHTS: Record<string, number> = { jaw: 0, blink: 1, smile: 0.6, mouth_open: 1, mouth_round: 0, mouth_wide: 0 };

const face = faceGlb();
const stage = (sha: string, params: JsonObject = {}): Record<string, JsonObject> => ({
  cam: { kind: 'camera@1', params: { projection: 'perspective', position: [0.2, 1.71, 0.62], target: [0, 1.635, 0.03], fov: 28, near: 0.05, far: 50 } },
  sky: SHOW_SKY,
  sun: { kind: 'light.sun@1', params: { illuminance: 3, color: [1, 0.96, 0.9], shadow: true }, at: { rot: [-35, 25, 0] } },
  face: meshItem(sha, [0, 0, 0], params),
});
const capture = (doc: string, asset: { sha: string; path: string }, frames: number): JsonObject =>
  ({ call: 'view3d', doc, look: SHOW_LOOK, size: SIZE, fps: FPS, from: 0, frames, capture: 'every', targets: ['final'], evaluate: ['items/face/weights'], assets: { [asset.sha]: asset.path } });

function weightGaps(values: JsonValue | undefined, want: Record<string, number>, what: string): string[] {
  if (!isObject(values) || !isObject(values['items/face/weights'])) return [`${what}: items/face/weights is no {target: weight}: ${JSON.stringify(isObject(values) ? values['items/face/weights'] ?? null : null).slice(0, 200)}`];
  const got = values['items/face/weights'];
  return TARGETS.filter((t) => !(Math.abs(Number(got[t]) - (want[t] ?? 0)) <= 1e-6)).map((t) => `${what}: ${t} weighs ${JSON.stringify(got[t] ?? null)}, not ${want[t] ?? 0}`);
}

describe(`${AC7} the jaw and the stacked face: the screenshots, the recording and the one taste call on them`, () => {
  it(`${AC7} the run writes the jaw target at weights -0.5, 0, 1 and 1.5 and the face with a blink, a smile and a viseme stacked, with a recording of the stacked face, from the renderer's own output, and the owner's recorded call on exactly those says they look right`, () => {
    requireMetal();
    const out = dir();
    const asset = writeAsset(out, face);
    const jawDocs = JAW.map(([w], k) => writeJson(out, `jaw-${k}`, sceneDoc(`jaw-528-${k}`, {
      title: `The face with its jaw target at weight ${w}`, span: '1s', fps: FPS, assets: { face: asset.sha }, items: stage(asset.sha, { weights: { jaw: w } }),
    })));
    const stacked = writeJson(out, 'stacked', sceneDoc('stacked-528', {
      title: 'The face with an idle blink, a smile channel and a narration\'s visemes stacked', span: '3s', fps: FPS, assets: { face: asset.sha },
      items: stage(asset.sha, { visemes: VISEMES }),
      extra: {
        clips: { idle: { from_asset: { asset: 'face', animation: 'idle' } } },
        placements: { face_idle: { clip: 'idle', slots: { item: 'face' }, start: '0s' } },
        channels: { smile: weightChannel('face', 'smile', [{ t: 0, value: 0.6 }, { t: 3, value: 0.6 }]) },
        occurrences: { 'face.visemes': SPOKEN.map(([t, shape]) => ({ t: Math.round(t * FLICKS), kind: 'viseme', shape, line: 'line-1' })) },
      },
    }));
    const replies = runGpu(gpu(), out, [...jawDocs.map((doc) => capture(doc, asset, 1)), capture(stacked, asset, FRAMES)]);
    const drawn = replies.map((reply, k) => framesOf(reply, k < JAW.length ? `the jaw at weight ${JAW[k]![0]}` : 'the stacked face'));
    noFailures([
      ...JAW.flatMap(([w], k) => weightGaps(frameOf(drawn[k]!, 0, `the jaw at weight ${w}`)['values'], { jaw: w }, `the jaw screenshot at weight ${w}`)),
      ...weightGaps(frameOf(drawn[JAW.length]!, STACKED_FRAME, 'the stacked face')['values'], STACKED_WEIGHTS, `the stacked face at ${STACKED_FRAME / FPS} s`),
    ], 'the evaluated weights of the frames the pictures show');
    const png = (frames: Map<number, JsonObject>, n: number, what: string): Buffer => {
      const hash = str(frameOf(frames, n, what)['final'], `${what}: frame ${n}'s final`);
      const bytes = readFileSync(join(out, `${hash}.png`));
      expect(sha256(bytes), `${what}: frame ${n}'s PNG hashes to its name`).toBe(hash);
      return bytes;
    };
    mkdirSync(SHOTS, { recursive: true });
    const hashes: Record<string, string> = {};
    const keep = (name: string, bytes: Buffer): void => { writeFileSync(join(SHOTS, name), bytes); hashes[name] = sha256(bytes); };
    JAW.forEach(([w, name], k) => keep(name, png(drawn[k]!, 0, `the jaw at weight ${w}`)));
    keep(STACKED, png(drawn[JAW.length]!, STACKED_FRAME, 'the stacked face'));
    keep(RECORDING, encodeApng(Array.from({ length: FRAMES }, (_, n) => decodePng(png(drawn[JAW.length]!, n, 'the stacked face'))), FPS));
    expect(new Set(JAW.map(([, n]) => hashes[n])).size, 'the four jaw screenshots are four different pictures').toBe(JAW.length);
    const listed = NAMES.map((n) => `  docs/evidence/528/${n}  ${hashes[n]}`).join('\n');
    console.log(`${AC7}: written from this run's pixels:\n${listed}`);
    if (!existsSync(TASTE)) inconclusive(`no taste call is recorded: show the owner\n${listed}\nand record the answer in tests/acceptance/528/bounds/TASTE.json`);
    const c = JSON.parse(readFileSync(TASTE, 'utf8')) as Record<string, JsonValue>;
    expect(c['issue'], 'TASTE.json: issue').toBe(528);
    expect(c['criterion'], 'TASTE.json: criterion').toBe('#528.c3c82001');
    expect(['looks_right', 'looks_wrong'], 'TASTE.json: verdict').toContain(c['verdict']);
    expect(typeof c['who'] === 'string' && c['who'].trim() !== '', 'TASTE.json: who made the call').toBe(true);
    expect(typeof c['when'] === 'string' && !Number.isNaN(Date.parse(c['when'])), 'TASTE.json: when, an ISO 8601 time').toBe(true);
    const recorded = (c['screenshots'] ?? {}) as Record<string, JsonValue>;
    expect(Object.keys(recorded).sort(), 'TASTE.json names the four jaw screenshots, the stacked face and its recording').toEqual([...NAMES].sort());
    const other = NAMES.filter((n) => recorded[n] !== hashes[n]);
    if (other.length) inconclusive(`the recorded call was made on other pictures than this run's: ${other.map((n) => `${n} recorded ${String(recorded[n])}, drawn ${hashes[n]}`).join('; ')}`);
    if (c['verdict'] === 'looks_wrong') expect.fail(`the taste call (${String(c['who'])}, ${String(c['when'])}) says they don't look right`);
  }, TIMEOUT);
});
