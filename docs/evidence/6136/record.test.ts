import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { it, type TestContext } from 'vitest';
import {
  appShowing, capturedFrames, cleanUpAfterTheFile, deepShow, hubShowing, input, playheadAt, presentationOf, screenScale, stopHub, underTheGpuLease, useApp,
  type Hub, type JsonObject, type Presentation, type Size,
} from '../../../tests/acceptance/3517/helpers.ts';
import { boxVerts, buildGlb, merge, quat } from '../../../tests/acceptance/526/evaluation/rig.ts';

const app = useApp();
cleanUpAfterTheFile();

const WORK = join(tmpdir(), 'deep-6136-evidence');
const MAIN_APP = process.env['DEEP_6136_MAIN_APP'] ?? '';
const PLANTED = 'reads_unread_asset_span';
const DOC = '01JB6136E00000000000000001';
const PANEL = 'p0';
const SIZE: Size = [640, 360];
const RATE = 0.25;
const PLAY_AT_MS = 1_000;
const RUN_MS = 7_000;
const FPS = 12;
const TURN_S = [0, 0.3, 0.6, 0.9, 1.2];
const LICENSE = { id: 'CC0-1.0', terms: 'https://creativecommons.org/publicdomain/zero/1.0/legalcode', shareable: true, credit: 'Made by #6136 evidence' };

const sha256 = (bytes: Buffer): string => createHash('sha256').update(bytes).digest('hex');

function clockHand(): Buffer {
  const hub = boxVerts([-0.1, 0.9, -0.06], [0.1, 1.1, 0.06], () => [['pivot', 1]]);
  const hand = boxVerts([-0.035, 0.88, -0.04], [0.035, 1.92, 0.04], () => [['hand', 1]]);
  return buildGlb({
    nodes: [{ name: 'pivot', t: [0, 1, 0] }, { name: 'hand', parent: 'pivot' }],
    joints: ['pivot', 'hand'],
    ...merge(hub, hand),
    animations: { turn: [{ node: 'hand', path: 'rotation', times: TURN_S, values: TURN_S.map((_, k) => quat([0, 0, 1], -90 * k)) }] },
  });
}

function clock(sha: string): JsonObject {
  const ticks = Object.fromEntries(Array.from({ length: 12 }, (_, k) => {
    const a = (k * Math.PI) / 6;
    return [`tick${k}`, { kind: 'mark.box@1', params: { size: [0.05, k % 3 === 0 ? 0.22 : 0.12, 0.02] }, at: { pos: [Math.sin(a) * 1.02, 1 + Math.cos(a) * 1.02, -0.06], rot: [0, 0, (-k * 180) / 6] }, material: 'ink' }];
  }));
  const items: JsonObject = {
    cam: { kind: 'camera@1', params: { projection: 'perspective', position: [0, 1, 6.4], target: [0, 1, 0], fov: 42, near: 0.05, far: 100 } },
    sky: { kind: 'sky@1', params: { top: [0.3, 0.5, 0.85, 1], low: [0.75, 0.82, 0.9, 1], ambient_top: [0.6, 0.64, 0.72], ambient_low: [0.4, 0.4, 0.36] } },
    sun: { kind: 'light.sun@1', params: { illuminance: 3 }, at: { rot: [-30, 20, 0] } },
    paper: { kind: 'material@1', params: { base_color: [0.93, 0.91, 0.86, 1], roughness: 1 } },
    ink: { kind: 'material@1', params: { base_color: [0.16, 0.17, 0.2, 1], roughness: 0.7 } },
    face: { kind: 'mark.box@1', params: { size: [2.5, 2.5, 0.04] }, at: { pos: [0, 1, -0.1] }, material: 'paper' },
    ...ticks,
    hand: { kind: 'mesh.asset@1', params: { sha256: sha, node: { scene: 0 } }, at: { pos: [0, 0, 0] }, material: 'ink' },
  };
  return {
    format: 1, profile: 'scene', title: 'A clock hand turning through its glTF animation',
    description: 'A skinned hand whose only motion is its glTF turn, placed as a from_asset clip from 0 s over a 1.2 s transport: #6136 evidence.',
    size: SIZE, camera: 'cam', transport: { span: '1.2s', frame_rate: [30, 1] }, requires: { modules: { scene3d: '^1' } },
    assets: { rig: { sha256: sha, kind: 'mesh', license: LICENSE } },
    clips: { turn: { from_asset: { asset: 'rig', animation: 'turn' } } },
    placements: { 'hand-turn': { clip: 'turn', slots: { item: 'hand' }, start: '0s', order: 'a0' } },
    items: Object.fromEntries(Object.entries(items).map(([id, item], n) => [id, { id, name: id, order: `a${String(n).padStart(3, '0')}`, ...(item as JsonObject) }])),
  };
}

interface Staged { hub: Hub; shown: Presentation; replies: { atMs: number; reply: JsonObject }[] }
let staged: Promise<Staged> | undefined;

async function shownThenPlayedFromZero(): Promise<Staged> {
  const glb = clockHand();
  writeFileSync(join(WORK, 'clock.glb'), glb);
  const hub = await hubShowing([{ doc: DOC, panel: PANEL, rect: [0, 0, SIZE[0], SIZE[1]] }], [glb]);
  const file = join(WORK, 'clock.json');
  writeFileSync(file, `${JSON.stringify(clock(sha256(glb)), null, 1)}\n`);
  await deepShow(hub, DOC, file);
  const shown = await presentationOf(hub, DOC);
  const replies = [
    { atMs: 500, reply: await input(hub, PANEL, { type: 'control', control: 'rate', value: RATE }) },
    { atMs: PLAY_AT_MS, reply: await playheadAt(hub, PANEL, 0) },
    { atMs: PLAY_AT_MS, reply: await input(hub, PANEL, { type: 'control', control: 'playhead', value: null }) },
  ];
  await stopHub(hub);
  return { hub, shown, replies };
}

async function recorded(ctx: TestContext, label: string, bin: string, planted?: string): Promise<JsonObject[]> {
  await screenScale(ctx, bin);
  const s = await (staged ??= shownThenPlayedFromZero());
  const captureMs = Array.from({ length: Math.floor(((RUN_MS - 1_200) * FPS) / 1000) }, (_, k) => 900 + (k * 1000) / FPS);
  const report = await appShowing(ctx, bin, { hub: s.hub, window: SIZE, runMs: RUN_MS, revisions: [s.shown], replies: s.replies, captureMs, ...(planted ? { planted } : {}) });
  mkdirSync(join(WORK, label), { recursive: true });
  const all = report.frames.map((f) => ({ atMs: f.atMs, t: f.slots.find((x) => x.layer === s.shown.layer)?.t ?? null, seq: f.slots.find((x) => x.layer === s.shown.layer)?.frameSeq ?? null }));
  const frames = capturedFrames(report).map((f, k) => {
    const out = join(WORK, label, `frame-${String(k).padStart(4, '0')}.png`);
    copyFileSync(f.capture!, out);
    const slot = f.slots.find((x) => x.layer === s.shown.layer);
    return { atMs: f.atMs, file: out, t: slot?.t ?? null, seq: slot?.frameSeq ?? null };
  });
  writeFileSync(join(WORK, `${label}-frames.json`), `${JSON.stringify(all)}\n`);
  return frames;
}

const screenLocked = (): boolean => /CGSSessionScreenIsLocked<\/key>\s*<true/.test(spawnSync('ioreg', ['-n', 'Root', '-d1', '-a'], { encoding: 'utf8' }).stdout);
const mainCommit = (): string | null => (existsSync(join(dirname(MAIN_APP), 'commit')) ? readFileSync(join(dirname(MAIN_APP), 'commit'), 'utf8').trim() : null);

it('records the app window playing a glTF clock hand at a quarter of its rate, on main and at this head', async (ctx) => {
  if (screenLocked()) ctx.skip('BLOCKED: the screen is locked, so the app window draws nothing');
  rmSync(WORK, { recursive: true, force: true });
  mkdirSync(WORK, { recursive: true });
  await underTheGpuLease(ctx, async () => {
    const before = MAIN_APP ? { label: 'main', frames: await recorded(ctx, 'main', MAIN_APP) } : { label: 'planted', frames: await recorded(ctx, 'planted', app(), PLANTED) };
    const head = await recorded(ctx, 'head', app());
    writeFileSync(join(WORK, 'record.json'), `${JSON.stringify({ rate: RATE, playAtMs: PLAY_AT_MS, fps: FPS, mainCommit: MAIN_APP ? mainCommit() : null, before, head }, null, 1)}\n`);
  });
}, 3_600_000);
