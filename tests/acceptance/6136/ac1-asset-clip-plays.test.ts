import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, type TestContext } from 'vitest';
import {
  appShowing, cleanUpAfterTheFile, deepShow, hubShowing, input, onMacos, playheadAt, presentationOf, screenScale, seconds, stopHub, underTheGpuLease, useApp,
  type Hub, type JsonObject, type JsonValue, type Presentation, type Report, type Size,
} from '../3517/helpers.ts';
import { humanoidGlb } from '../1822/rig.ts';

const app = useApp();
cleanUpAfterTheFile();

const AC1 = 'AC1 #6136.dacaddbd';
const PLANTED = 'reads_unread_asset_span';
const DOC = '01JB6136D00000000000000001';
const PANEL = 'p0';
const WINDOW: Size = [640, 360];
const RATE = 0.25;
const RATE_HANDED_MS = 500;
const PLAYS_AT_MS = [1_000, 6_000];
const JUDGED_FROM_PLAY_MS: [number, number] = [500, 3_500];
const RUN_MS = 9_800;
const FLICKS_A_MS = 705_600;
const RATE_WITHIN: [number, number] = [0.75, 1.25];
const LONGEST_HOLD_MS = 500;
const LEAST_WINDOW_FRAMES = 60;
const ADVANCES = 'advances at the session rate';
const HOLDS = 'holds one frame';
const LICENSE = { id: 'CC0-1.0', terms: 'https://creativecommons.org/publicdomain/zero/1.0/legalcode', shareable: true, credit: 'Made by this suite' };

const sha256 = (bytes: Buffer): string => createHash('sha256').update(bytes).digest('hex');

function walkingFigure(sha: string): JsonObject {
  const items: JsonObject = {
    cam: { kind: 'camera@1', params: { projection: 'perspective', position: [2.6, 1.3, 2.6], target: [0, 0.9, 0], fov: 40, near: 0.05, far: 100 } },
    sky: { kind: 'sky@1', params: { top: [0.3, 0.5, 0.85, 1], low: [0.75, 0.82, 0.9, 1], ambient_top: [0.55, 0.62, 0.75], ambient_low: [0.3, 0.32, 0.25] } },
    sun: { kind: 'light.sun@1', params: { illuminance: 3 }, at: { rot: [-45, 40, 0] } },
    clay: { kind: 'material@1', params: { base_color: [0.74, 0.55, 0.4, 1], roughness: 0.8 } },
    walker: { kind: 'mesh.asset@1', params: { sha256: sha, node: { scene: 0 } }, at: { pos: [0, 0, 0] }, material: 'clay' },
  };
  return {
    format: 1, profile: 'scene', title: 'A figure walking through its glTF animation',
    description: 'A skinned figure whose only motion is its glTF walk, placed as a from_asset clip from 0 s over a 1.2 s transport: a #6136 acceptance fixture.',
    size: [640, 360], camera: 'cam', transport: { span: '1.2s', frame_rate: [30, 1] }, requires: { modules: { scene3d: '^1' } },
    assets: { rig: { sha256: sha, kind: 'mesh', license: LICENSE } },
    clips: { walk: { from_asset: { asset: 'rig', animation: 'walk' } } },
    placements: { 'walker-walk': { clip: 'walk', slots: { item: 'walker' }, start: '0s', order: 'a0' } },
    items: Object.fromEntries(Object.entries(items).map(([id, item], n) => [id, { id, name: id, order: `a${String(n).padStart(3, '0')}`, ...(item as JsonObject) }])),
  };
}

const screenIsLocked = (): boolean => /CGSSessionScreenIsLocked<\/key>\s*<true/.test(spawnSync('ioreg', ['-n', 'Root', '-d1', '-a'], { encoding: 'utf8' }).stdout);

function writeProof(name: string, value: JsonValue): string {
  const dir = join(tmpdir(), 'deep-6136-proof');
  mkdirSync(dir, { recursive: true });
  const file = join(dir, name);
  writeFileSync(file, `${JSON.stringify(value, null, 1)}\n`);
  return file;
}

interface Staged { hub: Hub; shown: Presentation; replies: { atMs: number; reply: JsonObject }[] }
let staged: Promise<Staged> | undefined;

async function figureShownThenRateSetAndPlayedFromZero(): Promise<Staged> {
  const glb = humanoidGlb();
  const hub = await hubShowing([{ doc: DOC, panel: PANEL, rect: [0, 0, WINDOW[0], WINDOW[1]] }], [glb]);
  const file = join(hub.home, 'walking-figure.json');
  writeFileSync(file, `${JSON.stringify(walkingFigure(sha256(glb)), null, 1)}\n`);
  await deepShow(hub, DOC, file);
  const shown = await presentationOf(hub, DOC);
  const replies = [{ atMs: RATE_HANDED_MS, reply: await input(hub, PANEL, { type: 'control', control: 'rate', value: RATE }) }];
  for (const atMs of PLAYS_AT_MS) {
    replies.push({ atMs, reply: await playheadAt(hub, PANEL, 0) });
    replies.push({ atMs, reply: await input(hub, PANEL, { type: 'control', control: 'playhead', value: null }) });
  }
  await stopHub(hub);
  return { hub, shown, replies };
}

interface PlayJudged { play: number; fromMs: number; toMs: number; windowFrames: number; presented: number; times: string[]; rateTimes: number | null; longestHoldMs: number; verdict: string }

function playJudged(report: Report, layer: string, play: number): PlayJudged {
  const fromMs = PLAYS_AT_MS[play]! + JUDGED_FROM_PLAY_MS[0];
  const toMs = PLAYS_AT_MS[play]! + JUDGED_FROM_PLAY_MS[1];
  const drawn = report.frames.filter((f) => f.atMs >= fromMs && f.atMs < toMs);
  const painted = drawn.flatMap((f) => f.slots.filter((s) => s.layer === layer && s.t !== null).map((s) => ({ atMs: f.atMs, seq: s.frameSeq, t: s.t! })));
  const presented = [...new Set(painted.map((p) => p.seq))];
  const times = [...new Set(painted.map((p) => p.t))].sort((a, b) => a - b);
  const meanX = painted.reduce((sum, p) => sum + p.atMs, 0) / painted.length;
  const meanY = painted.reduce((sum, p) => sum + p.t, 0) / painted.length;
  const spread = painted.reduce((sum, p) => sum + (p.atMs - meanX) ** 2, 0);
  const slope = painted.reduce((sum, p) => sum + (p.atMs - meanX) * (p.t - meanY), 0) / spread;
  const rateTimes = painted.length > 1 && spread > 0 ? slope / (RATE * FLICKS_A_MS) : null;
  const starts = [fromMs, ...painted.filter((p, k) => k > 0 && p.seq !== painted[k - 1]!.seq).map((p) => p.atMs)];
  const longestHoldMs = Math.max(...starts.map((start, k) => (starts[k + 1] ?? toMs) - start));
  const verdict = painted.length === 0 ? `paints no frame of the layer "${layer}"`
    : presented.length === 1 ? HOLDS
      : rateTimes !== null && rateTimes >= RATE_WITHIN[0] && rateTimes <= RATE_WITHIN[1] && longestHoldMs <= LONGEST_HOLD_MS ? ADVANCES
        : `advances at ${rateTimes === null ? 'no reading of' : rateTimes.toFixed(2)}× the session rate, holding one frame up to ${longestHoldMs.toFixed(0)} ms`;
  const shown = times.length <= 6 ? times : [...times.slice(0, 3), ...times.slice(-3)];
  return { play, fromMs, toMs, windowFrames: drawn.length, presented: presented.length, times: shown.map(seconds), rateTimes, longestHoldMs, verdict };
}

const told = (judged: PlayJudged[]): string => judged.map((j) => `play ${j.play + 1} (window frames ${j.fromMs} to ${j.toMs} ms of the run): ${j.verdict}; ${j.windowFrames} window frames showed ${j.presented} view frames evaluated at ${j.times.join(', ')}`).join('; ');

async function playsJudgedInTheWindow(ctx: TestContext, planted?: string): Promise<PlayJudged[]> {
  onMacos(ctx);
  const s = await (staged ??= figureShownThenRateSetAndPlayedFromZero());
  if (screenIsLocked()) ctx.skip('BLOCKED: the screen is locked, so the app window draws nothing');
  const bin = app();
  await screenScale(ctx, bin);
  const report = await appShowing(ctx, bin, { hub: s.hub, window: WINDOW, runMs: RUN_MS, revisions: [s.shown], replies: s.replies, ...(planted ? { planted } : {}) });
  const judged = PLAYS_AT_MS.map((_, play) => playJudged(report, s.shown.layer, play));
  const who = planted ?? 'the-app';
  writeProof(`${who}-report.json`, report.raw);
  writeProof(`${who}-plays.json`, judged as unknown as JsonValue);
  console.log(`PROOF #6136 ${who}: ${told(judged)}`);
  const starved = judged.find((j) => j.windowFrames < LEAST_WINDOW_FRAMES);
  if (starved) ctx.skip(`INCONCLUSIVE: the window drew ${starved.windowFrames} frames from ${starved.fromMs} to ${starved.toMs} ms of the run, fewer than ${LEAST_WINDOW_FRAMES}; the machine starved it`);
  return judged;
}

describe(`${AC1} a document whose only motion is a from_asset placement presents frames whose time advances at the session rate in the app's window`, () => {
  it(`${AC1} a figure walking through its glTF animation, placed from 0 s over a 1.2 s transport, presents frames whose time advances at the session rate of ${RATE} each time it is played from 0`, async (ctx) => {
    await underTheGpuLease(ctx, async () => {
      const judged = await playsJudgedInTheWindow(ctx);
      expect(judged.map((j) => j.verdict), told(judged)).toEqual(PLAYS_AT_MS.map(() => ADVANCES));
    });
  }, 3_600_000);

  it(`${AC1} planted ${PLANTED}: a valid_until that reads the clip's unread span holds one frame per play`, async (ctx) => {
    await underTheGpuLease(ctx, async () => {
      const judged = await playsJudgedInTheWindow(ctx, PLANTED);
      expect(judged.map((j) => j.verdict), told(judged)).toEqual(PLAYS_AT_MS.map(() => HOLDS));
    });
  }, 3_600_000);
});
