import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { TestContext } from 'vitest';
import {
  cleanUpAfterTheFile, deepShow, hubShowing, onAReferenceMac, renderBackOf, screenScale, slotSize, stopHub, tempDir, underTheGpuLease, useApp, type Box,
  type JsonObject, type Picture, type Size,
} from '../3517/helpers.ts';
import { AC3, docId, fixture, keptAsProof, said, stillShownInTheApp, windowAgainstRenderBack, type Stage, type Still } from './helpers.ts';

const app = useApp();
cleanUpAfterTheFile();

const SIZE: Size = [320, 240];
const PANEL: Box = [0, 0, 320, 240];

interface Case { kind: string; item: string; still: Still; bare: string }
const CASES: Case[] = [
  { kind: 'arrange@1', item: 'arrangement', still: { name: 'the arranged crate', doc: docId(31), file: 'arranged-crate.json', kept: [], size: SIZE }, bare: docId(41) },
  { kind: 'overlay.view@1', item: 'from-above', still: { name: 'the view from above', doc: docId(32), file: 'view-overlay.json', kept: [], size: SIZE }, bare: docId(42) },
  { kind: 'overlay.frame@1', item: 'tag', still: { name: 'the pinned tag', doc: docId(33), file: 'overlay-frame.json', kept: [], size: SIZE }, bare: docId(43) },
];

async function renderBackWithout(ctx: TestContext, c: Case): Promise<Picture> {
  const size = slotSize(SIZE, PANEL, await screenScale(ctx, app()));
  const document = JSON.parse(readFileSync(fixture(c.still.file), 'utf8')) as JsonObject;
  delete (document['items'] as JsonObject)[c.item];
  const file = join(tempDir(), `without-${c.item}.json`);
  writeFileSync(file, JSON.stringify(document));
  const hub = await hubShowing([{ doc: c.bare, panel: 'main', rect: PANEL }]);
  const reply = await deepShow(hub, c.bare, file, { size });
  const bare = renderBackOf(hub, reply, size, `${c.still.name} without ${c.item}`);
  await stopHub(hub);
  keptAsProof(`${c.still.name.replaceAll(' ', '-')}-without-${c.item}-render-back.png`, bare.bytes);
  return bare;
}

function renderBackDrawsIt(c: Case, s: Stage, bare: Picture): string[] {
  said(`${c.still.name}: render-back's frame ${s.back.pixelHash}; without ${c.item} ${bare.pixelHash}`);
  if (bare.pixelHash !== s.back.pixelHash) return [];
  return [`BLOCKED: render-back's frame of the document with ${c.kind} is its frame without the item \`${c.item}\` (pixel hash ${bare.pixelHash}): render-back draws nothing of the ${c.kind}, so a frame equal to it doesn't show the ${c.kind} painted`];
}

describe(`${AC3} a document with arrange@1, one with overlay.view@1 and one with overlay.frame@1 are each painted, equal by pixel hash to render-back's frame`, () => {
  for (const c of CASES) {
    it(`${AC3} a document with ${c.kind} is painted in the app's window as render-back's frame, by pixel hash, and render-back's frame draws the ${c.kind}`, async (ctx) => {
      await onAReferenceMac(ctx);
      await underTheGpuLease(ctx, async () => {
        const { report, s } = await stillShownInTheApp(ctx, app(), c.still);
        const bare = await renderBackWithout(ctx, c);
        const found = [...renderBackDrawsIt(c, s, bare), ...windowAgainstRenderBack(report, s, `${c.still.name} (${c.kind})`, 'the app').map((f) => f.text)];
        expect(found).toEqual([]);
      });
    }, 3_600_000);
  }
});
