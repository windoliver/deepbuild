import { copyFileSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { it } from 'vitest';
import type { TestContext } from 'vitest';
import {
  appShowing, capturedFrames, cleanUpAfterTheFile, deepShow, hubShowing, input, picture, pixelHash, playheadAt, presentationOf, renderBackOf,
  screenScale, slotSize, stopHub, underTheGpuLease, useApp, type Box, type Image, type JsonObject, type Size,
} from '../../../tests/acceptance/3517/helpers.ts';
import { flatDoc, nadirDoc, orbitDoc, tiltedDoc } from '../../../tests/acceptance/1369/fixtures.ts';

const app = useApp();
cleanUpAfterTheFile();
const WORK = join(tmpdir(), 'deep-1369-evidence');
const CELL: Size = [640, 360];
const COLS = 2;
const ROWS = 2;
const SEEK_AT_MS = 1_000;
const RUN_MS = 13_000;
const FPS = 10;

interface Cell { key: string; title: string; doc: JsonObject; moving: boolean }
const CELLS: Cell[] = [
  { key: 'flat', title: 'A flat Albers map: graticule, scale bar, north arrow', doc: flatDoc(), moving: false },
  { key: 'nadir', title: 'A camera straight down: the scale bar', doc: nadirDoc(), moving: false },
  { key: 'tilted', title: 'Tilted 45°: the bar refused, a ground bar, the locator inset', doc: tiltedDoc(), moving: false },
  { key: 'orbit', title: 'A 10 s orbit: bar, ground bar, north, graticule, locator', doc: orbitDoc(), moving: true },
];

const docOf = (n: number): string => `01JB1369E${String(n).padStart(17, '0')}`;
const panelOf = (i: number): string => `p${i}`;
const rectOf = (i: number): Box => [(i % COLS) * CELL[0], Math.floor(i / COLS) * CELL[1], CELL[0], CELL[1]];

function shownFile(c: Cell): string {
  const { layers: _layers, ...doc } = c.doc;
  const items = Object.fromEntries(Object.entries(doc['items'] as JsonObject).map(([id, item]) => {
    const { layer: _layer, ...rest } = item as JsonObject;
    return [id, rest];
  }));
  const file = join(WORK, `${c.key}.json`);
  writeFileSync(file, `${JSON.stringify({ ...doc, items }, null, 1)}\n`);
  return file;
}

function crop(image: Image, [x, y, w, h]: Box): Image {
  const rgba = new Uint8Array(w * h * 4);
  for (let row = 0; row < h; row++) rgba.set(image.rgba.subarray(((y + row) * image.width + x) * 4, ((y + row) * image.width + x + w) * 4), row * w * 4);
  return { width: w, height: h, rgba };
}

const sizeOf = (doc: JsonObject): Size => doc['size'] as Size;

it('records the app showing #1369\'s map furniture on a flat map, a nadir view, a tilted view and an orbit in one window', async (ctx: TestContext) => {
  rmSync(WORK, { recursive: true, force: true });
  mkdirSync(WORK, { recursive: true });
  const files = CELLS.map(shownFile);
  await underTheGpuLease(ctx, async () => {
    const scale = await screenScale(ctx, app());
    const hub = await hubShowing(CELLS.map((_, i) => ({ doc: docOf(i), panel: panelOf(i), rect: rectOf(i) })));
    const backs: (string | null)[] = CELLS.map(() => null);
    const sizes: Size[] = CELLS.map((c) => slotSize(sizeOf(c.doc), rectOf(0), scale));
    for (const [i, c] of CELLS.entries()) {
      if (c.moving) {
        await deepShow(hub, docOf(i), files[i]!);
        continue;
      }
      const reply = await deepShow(hub, docOf(i), files[i]!, { size: sizes[i]! });
      backs[i] = join(WORK, `render-back-${c.key}.png`);
      writeFileSync(backs[i]!, renderBackOf(hub, reply, sizes[i]!, c.title).bytes);
    }
    const shown = await Promise.all(CELLS.map((_, i) => presentationOf(hub, docOf(i))));
    const orbit = panelOf(CELLS.findIndex((c) => c.moving));
    const replies = [
      { atMs: SEEK_AT_MS, reply: await playheadAt(hub, orbit, 0) },
      { atMs: SEEK_AT_MS, reply: await input(hub, orbit, { type: 'control', control: 'playhead', value: null }) },
    ];
    await stopHub(hub);
    const captureMs = Array.from({ length: Math.floor(((RUN_MS - 1_300) * FPS) / 1000) }, (_, k) => 900 + (k * 1000) / FPS);
    const report = await appShowing(ctx, app(), {
      hub, window: [CELL[0] * COLS, CELL[1] * ROWS], runMs: RUN_MS,
      revisions: shown.map((p) => ({ doc: '', presented: p.presented, rev: 0, rect: [0, 0, 0, 0], layer: '' })), replies, captureMs,
    });
    const frames = capturedFrames(report).map((f, k) => {
      const file = join(WORK, `window-${String(k).padStart(4, '0')}.png`);
      copyFileSync(f.capture!, file);
      return { atMs: f.atMs, file };
    });
    const still = frames.find((f) => f.atMs >= SEEK_AT_MS + 3_000) ?? frames.at(-1)!;
    const window = picture(still.file, 'the window');
    const cells = CELLS.map((c, i) => {
      const cell = rectOf(i).map((n) => Math.round(n * report.scale)) as Box;
      const back = backs[i] ? picture(backs[i]!, `${c.title}: render-back`) : null;
      return { key: c.key, title: c.title, moving: c.moving, cell, windowHash: pixelHash(crop(window.image, cell)), renderBack: backs[i], renderBackHash: back ? back.pixelHash : null, renderBackSize: back ? [back.image.width, back.image.height] : null };
    });
    writeFileSync(join(WORK, 'record.json'), `${JSON.stringify({ scale: report.scale, seekAtMs: SEEK_AT_MS, still: still.file, stillAtMs: still.atMs, cells, frames }, null, 1)}\n`);
  });
}, 3_600_000);
