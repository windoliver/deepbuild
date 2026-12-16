import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { it } from 'vitest';
import type { TestContext } from 'vitest';
import {
  REPO, appShowing, capturedFrames, cleanUpAfterTheFile, deepShow, hubShowing, input, picture, pixelHash, playheadAt, presentationOf, renderBackOf,
  screenScale, slotSize, stopHub, underTheGpuLease, useApp, type Box, type Hub, type Image, type JsonObject, type Report, type Size,
} from '../../../tests/acceptance/3517/helpers.ts';

const app = useApp();
cleanUpAfterTheFile();

const WORK = join(tmpdir(), 'deep-3807-evidence');
const BLIND = join(REPO, 'tests/acceptance/3807/fixtures');
const REDRAFT = join(REPO, 'tests/acceptance/3807-redraft-ac6/fixtures');
const CELL: Size = [320, 240];
const COLS = 4;
const ROWS = 2;
const RATE_AT_MS = 500;
const SEEK_AT_MS = 1_000;
const RUN_MS = 12_500;
const FPS = 12;
const SCREENSHOT_AFTER_MS = 5_000;
const docOf = (n: number): string => `01JB3807E${String(n).padStart(17, '0')}`;
const sha256 = (bytes: Buffer): string => createHash('sha256').update(bytes).digest('hex');

interface Cell { key: string; title: string; criterion: string; file: string; kept: Buffer[]; moving: boolean }

function brightDirt(dir: string): { file: string; kept: Buffer[] } {
  const checker = readFileSync(join(REDRAFT, 'checker.png'));
  const look = JSON.parse(readFileSync(join(REDRAFT, 'dirt.look.json'), 'utf8')) as JsonObject;
  look['id'] = 'bright-dirt-3807';
  look['description'] = 'A #3807 evidence look: a dark ground and a strong bloom whose lens dirt is the checker beside it.';
  look['bloom'] = { intensity: 0.35, radius: 0.85, dirt: { texture: sha256(checker), intensity: 8 } };
  const lookBytes = Buffer.from(`${JSON.stringify(look, null, 1)}\n`);
  const doc = JSON.parse(readFileSync(join(REDRAFT, 'lens-dirt.json'), 'utf8')) as JsonObject;
  const assets = doc['assets'] as JsonObject;
  doc['id'] = 'bright-dirt-3807';
  doc['title'] = 'A glowing box in a look whose bloom has lens dirt';
  doc['description'] = 'A glowing box on a dark sky in a look whose strong bloom carries a checker as lens dirt: #3807 evidence.';
  doc['look'] = { asset: 'bright-dirt-3807@1' };
  doc['assets'] = { 'bright-dirt-3807': { ...(assets['dirt-3807'] as JsonObject), sha256: sha256(lookBytes) }, checker: assets['checker']! };
  delete doc['layers'];
  const items = Object.fromEntries(Object.entries(doc['items'] as JsonObject).map(([id, item]) => {
    const { layer: _layer, ...rest } = item as JsonObject;
    return [id, rest];
  })) as JsonObject;
  doc['items'] = items;
  items['sky'] = { ...(items['sky'] as JsonObject), params: { top: [0.02, 0.02, 0.04, 1], low: [0.03, 0.03, 0.05, 1], ambient_top: [0.05, 0.05, 0.05], ambient_low: [0.02, 0.02, 0.02] } };
  items['glow'] = { id: 'glow', name: 'glow', order: 'a0025', kind: 'material@1', params: { base_color: [1, 0.85, 0.6, 1], emission: [1, 0.85, 0.6], emission_strength: 3 } };
  const block = items['block'] as JsonObject;
  items['block'] = { ...block, params: { size: [1, 1, 1] }, material: 'glow' };
  const file = join(dir, 'bright-dirt.json');
  writeFileSync(file, `${JSON.stringify(doc, null, 1)}\n`);
  return { file, kept: [lookBytes, checker] };
}

function cells(dir: string): Cell[] {
  const blind = (name: string): string => join(BLIND, name);
  const dirt = brightDirt(dir);
  return [
    { key: 'map', title: 'A box painted from a base-color map', criterion: 'AC1', file: blind('map-box.json'), kept: [readFileSync(blind('checker.png'))], moving: false },
    { key: 'inset', title: "A panel with an inset's picture", criterion: 'AC2', file: blind('inset-panel.json'), kept: [], moving: false },
    { key: 'dirt', title: "A look's bloom with lens dirt", criterion: 'Scope', file: dirt.file, kept: dirt.kept, moving: false },
    { key: 'arrange', title: 'arrange@1 sets the crate on the floor', criterion: 'AC3', file: blind('arranged-crate.json'), kept: [], moving: false },
    { key: 'view', title: 'overlay.view@1: the view from above', criterion: 'AC3', file: blind('view-overlay.json'), kept: [], moving: false },
    { key: 'frame', title: 'overlay.frame@1: the tag pinned to the box', criterion: 'AC3', file: blind('overlay-frame.json'), kept: [], moving: false },
    { key: 'text', title: 'A word that slides over a 3D box', criterion: 'AC5', file: blind('moving-text.json'), kept: [], moving: true },
    { key: 'rate', title: 'A box that slides, at the session rate 2', criterion: 'AC4', file: blind('rate-box.json'), kept: [], moving: true },
  ];
}

const panelOf = (i: number): string => `p${i}`;
const rectOf = (i: number): Box => [(i % COLS) * CELL[0], Math.floor(i / COLS) * CELL[1], CELL[0], CELL[1]];

function crop(image: Image, [x, y, w, h]: Box): Image {
  const rgba = new Uint8Array(w * h * 4);
  for (let row = 0; row < h; row++) rgba.set(image.rgba.subarray(((y + row) * image.width + x) * 4, ((y + row) * image.width + x + w) * 4), row * w * 4);
  return { width: w, height: h, rgba };
}

const WINDOWS_TOOL = join(WORK, 'windows');
function windowIdOf(pid: number): number | string {
  const listed = spawnSync(WINDOWS_TOOL, [String(pid)], { encoding: 'utf8' }).stdout.trim();
  return listed === '' ? `process ${pid} has no window on screen` : Number(listed);
}

function appChildPid(): number | undefined {
  const ps = spawnSync('ps', ['-A', '-o', 'pid=,ppid=,comm='], { encoding: 'utf8' });
  const line = ps.stdout.split('\n').map((l) => l.trim().split(/\s+/)).find((p) => Number(p[1]) === process.pid && (p[2] ?? '').endsWith('/deep-app'));
  return line ? Number(line[0]) : undefined;
}

async function screenshotWhileRunning(file: string): Promise<string> {
  const deadline = Date.now() + 120_000;
  let pid: number | undefined;
  while ((pid = appChildPid()) === undefined && Date.now() < deadline) await new Promise((r) => setTimeout(r, 200));
  if (pid === undefined) return 'no deep-app child process appeared';
  await new Promise((r) => setTimeout(r, SCREENSHOT_AFTER_MS));
  const id = windowIdOf(pid);
  if (typeof id === 'string') return id;
  const shot = spawnSync('screencapture', ['-x', '-o', `-l${id}`, file], { encoding: 'utf8' });
  return shot.status === 0 ? '' : `screencapture exited ${shot.status}: ${shot.stderr}`;
}

interface Staged { hub: Hub; layers: string[]; backs: (string | null)[]; replies: { atMs: number; reply: JsonObject }[]; presented: JsonObject[] }

async function stage(all: Cell[], size: Size): Promise<Staged> {
  const placed = all.map((_, i) => ({ doc: docOf(i), panel: panelOf(i), rect: rectOf(i) }));
  const hub = await hubShowing(placed, all.flatMap((c) => c.kept));
  const backs: (string | null)[] = all.map(() => null);
  const lookLast = [...all.keys()].sort((a, b) => Number(all[a]!.key === 'dirt') - Number(all[b]!.key === 'dirt'));
  for (const i of lookLast) {
    const c = all[i]!;
    if (c.moving) {
      await deepShow(hub, docOf(i), c.file);
      continue;
    }
    const reply = await deepShow(hub, docOf(i), c.file, { size });
    const back = renderBackOf(hub, reply, size, c.title);
    backs[i] = join(WORK, `render-back-${c.key}.png`);
    writeFileSync(backs[i]!, back.bytes);
  }
  const shown = await Promise.all(all.map((_, i) => presentationOf(hub, docOf(i))));
  const panel = panelOf(all.length - 1);
  const replies = [
    { atMs: RATE_AT_MS, reply: await input(hub, panel, { type: 'control', control: 'rate', value: 2 }) },
    { atMs: SEEK_AT_MS, reply: await playheadAt(hub, panel, 0) },
    { atMs: SEEK_AT_MS, reply: await input(hub, panel, { type: 'control', control: 'playhead', value: null }) },
  ];
  await stopHub(hub);
  return { hub, layers: shown.map((p) => p.layer), backs, replies, presented: shown.map((p) => p.presented) };
}

async function run(ctx: TestContext, s: Staged, name: string, planted?: string): Promise<JsonObject> {
  const dir = join(WORK, name);
  mkdirSync(dir, { recursive: true });
  const captureMs = Array.from({ length: Math.floor(((RUN_MS - 400 - 900) * FPS) / 1000) }, (_, k) => 900 + (k * 1000) / FPS);
  const screenshot = join(WORK, `screen-${name}.png`);
  const shooting = planted ? Promise.resolve('not taken for the planted run') : screenshotWhileRunning(screenshot);
  const report: Report = await appShowing(ctx, app(), {
    hub: s.hub, window: [CELL[0] * COLS, CELL[1] * ROWS], runMs: RUN_MS,
    revisions: s.presented.map((presented) => ({ doc: '', presented, rev: 0, rect: [0, 0, 0, 0], layer: '' })),
    replies: s.replies, captureMs, ...(planted ? { planted } : {}),
  });
  const why = await shooting;
  const frames = capturedFrames(report).map((f, k) => {
    const file = join(dir, `window-${String(k).padStart(4, '0')}.png`);
    copyFileSync(f.capture!, file);
    return { atMs: f.atMs, file, slots: f.slots.map((slot) => ({ layer: slot.layer, t: slot.t })) };
  });
  return { name, planted: planted ?? null, scale: report.scale, frames, screenshot: why === '' ? screenshot : null, screenshotWhy: why };
}

function measured(all: Cell[], s: Staged, head: JsonObject, scale: number): JsonObject[] {
  const frames = head['frames'] as { atMs: number; file: string }[];
  const still = frames.find((f) => f.atMs >= SEEK_AT_MS + 3_000) ?? frames.at(-1)!;
  const window = picture(still.file, 'the window');
  return all.map((c, i) => {
    const [x, y, w, h] = rectOf(i).map((n) => Math.round(n * scale)) as Box;
    const cut = crop(window.image, [x, y, w, h]);
    const back = s.backs[i] ? picture(s.backs[i]!, `${c.title}: render-back`).pixelHash : null;
    return { key: c.key, title: c.title, criterion: c.criterion, file: c.file, moving: c.moving, layer: s.layers[i]!, cell: [x, y, w, h], windowFile: still.file, atMs: still.atMs, windowHash: pixelHash(cut), renderBack: s.backs[i] ?? null, renderBackHash: back };
  });
}

it('records the app showing every #3807 feature in one window, and the window again under ignores_the_rate', async (ctx) => {
  rmSync(WORK, { recursive: true, force: true });
  mkdirSync(WORK, { recursive: true });
  const all = cells(WORK);
  const built = spawnSync('swiftc', ['-O', '-o', WINDOWS_TOOL, join(REPO, 'docs/evidence/3807/window.swift')], { encoding: 'utf8' });
  if (built.status !== 0) throw new Error(`windows.swift didn't build: ${built.stderr.slice(0, 400)}`);
  await underTheGpuLease(ctx, async () => {
    const scale = await screenScale(ctx, app());
    const size = slotSize(CELL, [0, 0, CELL[0], CELL[1]], scale);
    const s = await stage(all, size);
    const head = await run(ctx, s, 'head');
    const planted = await run(ctx, s, 'planted', 'ignores_the_rate');
    const cellsMeasured = measured(all, s, head, scale);
    writeFileSync(join(WORK, 'record.json'), `${JSON.stringify({ size, scale, seekAtMs: SEEK_AT_MS, rateAtMs: RATE_AT_MS, layers: s.layers, cells: cellsMeasured, runs: [head, planted] }, null, 1)}\n`);
  });
}, 3_600_000);
