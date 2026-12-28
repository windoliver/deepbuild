import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { type Image, type JsonObject, type JsonValue, REPO, blocked, decodePng, failsNaming, inconclusive, none, obj, objs, requireGpu, shown, str, useBins } from '../464/helpers.ts';
import { AC, LAYER, SIZE, docId, finishedLook, keptJson, keptText, newDir, pastelLut, presented, refusedLuts, runHub, sentScene, stillOf, storedScene, unlikeTheStill } from './helpers.ts';

const bins = useBins(['deep-show']);
const APP_BUILD = ['build', '--locked', '--release', '-p', 'deep-app', '--bin', 'deep-app', '--features', 'canvas-fixture'];
const RUN_MS = 8_000;
const CAPTURE_MS = 6_000;
let root = '';
let unbuilt = 'the app was not built';
beforeAll(() => {
  root = mkdtempSync(join(tmpdir(), 'deep-5685-app-'));
  const r = spawnSync('cargo', APP_BUILD, { cwd: REPO, encoding: 'utf8', maxBuffer: 2 ** 26, env: { ...process.env, CARGO_INCREMENTAL: '0', CARGO_PROFILE_DEV_DEBUG: '0' } });
  unbuilt = r.status === 0 ? '' : r.error?.message ?? r.stderr.slice(-3000);
  if (unbuilt === '') copyFileSync(join(resolve(REPO, process.env['CARGO_TARGET_DIR'] ?? 'target'), 'release', 'deep-app'), join(root, 'deep-app'));
});
afterAll(() => rmSync(root, { recursive: true, force: true }));

function requireUnlockedScreen(): void {
  requireGpu();
  const told = spawnSync('/usr/sbin/ioreg', ['-n', 'Root', '-d1', '-a'], { encoding: 'utf8' }).stdout ?? '';
  if (/<key>CGSSessionScreenIsLocked<\/key>\s*<true\/>/.test(told)) inconclusive("the screen is locked, so the app's window draws no frame");
}

let runs = 0;
function canvasFrames(evidence: string, look: string, planted?: string): JsonObject[] {
  requireUnlockedScreen();
  expect(unbuilt, `the app builds: cargo ${APP_BUILD.join(' ')}`).toBe('');
  const home = newDir(root, `run-${++runs}`);
  const doc = docId(runs);
  const layer: JsonObject = { layer: LAYER, owner: 'agent:alpha', band: 'agent', outline: false, name: null, items: [], scene: keptJson(evidence, storedScene(look, doc)) };
  const scenario = join(home, 'scenario.json');
  writeFileSync(scenario, JSON.stringify({
    evidence, window: SIZE, decode_ms: 0, run_ms: RUN_MS, capture_ms: [CAPTURE_MS], out: home,
    revisions: [{ at_ms: 0, presented: { doc, rev: 1, rect: [0, 0, ...SIZE], layers: [layer], items: [] } }],
  }));
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('DEEP_') && !k.startsWith('GIT_')));
  const r = spawnSync(join(root, 'deep-app'), ['--canvas', scenario], { cwd: REPO, env: { ...env, HOME: home, ...(planted ? { DEEP_CANVAS_PLANT: planted } : {}) }, encoding: 'utf8', maxBuffer: 2 ** 28, timeout: RUN_MS + 240_000, killSignal: 'SIGKILL' });
  const line = (r.stdout ?? '').split('\n').find((l) => l.startsWith('{'));
  if (line === undefined) { requireUnlockedScreen(); expect.fail(`deep-app --canvas prints no report (exit ${r.status}): ${(r.stderr ?? '').slice(-1500)}`); }
  const frames = objs(obj(JSON.parse(line) as JsonValue, 'the report')['frames'], "the report's frames");
  return frames.length > 0 ? frames : inconclusive("the app's window drew no frame");
}
const slotsOf = (frame: JsonObject): JsonObject[] => objs(frame['slots'] ?? [], "a frame's slots").filter((s) => s['layer'] === LAYER);
const reasonsIn = (frames: JsonObject[]): string[] =>
  [...new Set(frames.flatMap((f) => objs(f['reasons'] ?? blocked('a frame reports no reasons'), "a frame's reasons").map((r) => str(r['reason'], 'a reason'))))];

function slotPicture(frames: JsonObject[]): Image {
  const slot = frames.flatMap(slotsOf).find((s) => typeof s['pixels'] === 'string') ?? blocked(`no captured frame paints the scene from a GPU-layer slot; the reasons painted: ${shown(reasonsIn(frames))}`);
  const file = str(slot['pixels'], "the slot's pixels");
  return existsSync(file) ? decodePng(readFileSync(file)) : blocked(`the slot's picture isn't at ${file}`);
}
function canvasUnlikeTheStill(planted?: string): string[] {
  const evidence = newDir(root, 'evidence');
  const lut = keptText(evidence, pastelLut());
  const look = keptJson(evidence, finishedLook(lut));
  const slot = slotPicture(canvasFrames(evidence, look, planted));
  const [doc, bare] = [docId(901), docId(902)];
  const [reply, bareReply] = runHub(bins.bin('deep-show'), evidence, { [doc]: null, [bare]: null }, [
    presented(doc, sentScene(look), [slot.width, slot.height]),
    presented(bare, sentScene(keptJson(evidence, finishedLook(lut, 'color_transform'))), [slot.width, slot.height]),
  ]);
  const still = stillOf(evidence, reply!, 'the scene in its finished look');
  expect(unlikeTheStill(stillOf(evidence, bareReply!, 'the scene with no transform'), still, 'the still with no transform'), 'the LUT shows in the still').not.toEqual([]);
  return unlikeTheStill(slot, still, "the live canvas's frame");
}
let honest: string[] | undefined;
const honestCanvas = (): string[] => (honest ??= canvasUnlikeTheStill());

describe(`${AC[2]} the app's live canvas draws a finished look as the app's own still does`, () => {
  it(`${AC[2]} a scene whose look has an exposure, a tone map, a grade and a pinned 33³ LUT draws in the app's window as the app's still of it, at least 99% of pixels within 2 code values a channel`, () => {
    none(honestCanvas(), `${AC[2]} the live canvas against the still`);
  });
});

describe(`${AC[3]} a pinned asset that can't be admitted stops the live canvas`, () => {
  it(`${AC[3]} a scene whose LUT is missing from the store, or has a NaN in it, shows the reason with the intake's code in the app's window and draws no frame`, () => {
    const evidence = newDir(root, 'evidence');
    const problems = refusedLuts(evidence).flatMap(({ what, lut, code }) => {
      const frames = canvasFrames(evidence, keptJson(evidence, finishedLook(lut)));
      const reasons = reasonsIn(frames);
      return [
        ...(reasons.some((r) => r.includes(code)) ? [] : [`${what}: the window shows ${reasons.length === 0 ? 'no reason' : shown(reasons)}, not one with the code ${code}`]),
        ...(frames.some((f) => slotsOf(f).length > 0) ? [`${what}: the window draws a frame of the scene`] : []),
      ];
    });
    none(problems, `${AC[3]} the live canvas`);
  });
});

describe(`${AC[4]} a live canvas that drops the transform fails criterion 2`, () => {
  it(`${AC[4]} the app under DEEP_CANVAS_PLANT=drops_color_transform fails on its pixels the comparison the shipped app passes`, () => {
    none(honestCanvas(), 'the shipped app draws the still, so only the plant can fail');
    failsNaming(canvasUnlikeTheStill('drops_color_transform'), ["the live canvas's frame", "code values from the app's still"], 'drops_color_transform');
  });
});
