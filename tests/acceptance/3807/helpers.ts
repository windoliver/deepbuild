import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { TestContext } from 'vitest';
import {
  appShowing, capturedFrames, framesPainting, howTheyDiffer, hubShowing, picture, reasonsPainted, screenScale, seconds, shownWithItsRenderBack, slotOnScreen,
  slotSize, stopHub, type Box, type Frame, type Hub, type JsonValue, type Picture, type Report, type Size, type Staged,
} from '../3517/helpers.ts';

export const AC1 = 'AC1 #3807.f2f02eb9';
export const AC2 = 'AC2 #3807.6eccf98b';
export const AC3 = 'AC3 #3807.8a35bd40';
export const AC4 = 'AC4 #3807.c8e185c3';
export const AC5 = 'AC5 #3807.1ab3525e';
export const AC6 = 'AC6 #3807.c0fb8367';

const HERE = dirname(fileURLToPath(import.meta.url));
export const FIXTURES = join(HERE, 'fixtures');
export const fixture = (name: string): string => join(FIXTURES, name);
export const fixtureBytes = (name: string): Buffer => readFileSync(fixture(name));
export const docId = (n: number): string => `01JB3807D${String(n).padStart(17, '0')}`;

const PROOF_DIR = join(tmpdir(), 'deep-3807-proof');
export function keptAsProof(name: string, value: JsonValue | Buffer): string {
  mkdirSync(PROOF_DIR, { recursive: true });
  const file = join(PROOF_DIR, name);
  writeFileSync(file, Buffer.isBuffer(value) ? value : `${JSON.stringify(value, null, 1)}\n`);
  return file;
}
export const said = (line: string): void => console.log(`PROOF #3807 ${line}`);
export const evaluatedAt = (t: number | null): string => (t === null ? 'a time the report doesn\'t give (slots[].t)' : `${t} flicks (${seconds(t)})`);

export interface Still { name: string; doc: string; file: string; kept: string[]; size: Size }
export interface Stage extends Staged { hub: Hub }

const RUN_MS = 8_000;
const CAPTURE_MS = 6_000;
const staged = new Map<string, Promise<Stage>>();

async function stage(still: Still, panel: Box, size: Size): Promise<Stage> {
  const hub = await hubShowing([{ doc: still.doc, panel: 'main', rect: panel }], still.kept.map(fixtureBytes));
  const shown = await shownWithItsRenderBack(hub, still.doc, fixture(still.file), { size }, still.name);
  await stopHub(hub);
  keptAsProof(`${still.name.replaceAll(' ', '-')}-render-back.png`, shown.back.bytes);
  return { ...shown, hub };
}

export async function stillShownInTheApp(ctx: TestContext, bin: string, still: Still, planted?: string): Promise<{ report: Report; s: Stage }> {
  const panel: Box = [0, 0, still.size[0], still.size[1]];
  const size = slotSize(still.size, panel, await screenScale(ctx, bin));
  if (!staged.has(still.name)) staged.set(still.name, stage(still, panel, size));
  const s = await staged.get(still.name)!;
  const report = await appShowing(ctx, bin, {
    hub: s.hub, window: [panel[2], panel[3]], runMs: RUN_MS, revisions: [s.p], captureMs: [CAPTURE_MS], ...(planted ? { planted } : {}),
  });
  keptAsProof(`${still.name.replaceAll(' ', '-')}${planted ? `-${planted}` : ''}-report.json`, report.raw);
  return { report, s };
}

export interface Finding { kind: 'unpainted' | 'differs'; text: string }

function inItsPlace(report: Report, layer: string): string {
  return framesPainting(report, layer).length > 0 ? 'the layer is painted from a GPU-layer slot' : `in the layer's place the panel painted ${reasonsPainted(report, layer)}`;
}

export function slotAgainstRenderBack(report: Report, s: Stage, what: string, who: string): Finding[] {
  const layer = s.p.layer;
  if (framesPainting(report, layer).length === 0) {
    return [{ kind: 'unpainted', text: `${what} is not painted from a GPU-layer slot; in its layer's place the panel painted ${reasonsPainted(report, layer)}` }];
  }
  const on = slotOnScreen(capturedFrames(report)[0], layer, what);
  if (typeof on === 'string') return [{ kind: 'unpainted', text: on }];
  keptAsProof(`${what.replaceAll(' ', '-')}-${who.replaceAll(' ', '-')}-slot.png`, on.shown.bytes);
  said(`${what}, ${who}: the slot's frame ${on.shown.pixelHash}; render-back's ${s.back.pixelHash}`);
  if (on.shown.pixelHash === s.back.pixelHash) return [];
  return [{ kind: 'differs', text: `${what}: the slot's frame (pixel hash ${on.shown.pixelHash}) is not render-back's frame of revision ${s.p.rev} (${s.back.pixelHash}): ${howTheyDiffer(on.shown.image, s.back.image)}` }];
}

export function windowOf(frame: Frame | undefined, what: string): Picture | string {
  if (frame === undefined) return `${what}: no window frame was captured`;
  if (frame.capture === null) return `${what}: window frame ${frame.frame} was to be captured and gives no capture`;
  return picture(frame.capture, `${what}: the window's capture`);
}

export function windowAgainstRenderBack(report: Report, s: Stage, what: string, who: string): Finding[] {
  const layer = s.p.layer;
  const frame = capturedFrames(report)[0];
  const shown = windowOf(frame, what);
  if (typeof shown === 'string') return [{ kind: 'unpainted', text: shown }];
  keptAsProof(`${what.replaceAll(' ', '-')}-${who.replaceAll(' ', '-')}-window.png`, shown.bytes);
  const slot = frame!.slots.find((x) => x.layer === layer);
  const slotPixels = slot?.pixels ? picture(slot.pixels, `${what}: the slot's frame`).pixelHash : 'none';
  said(`${what}, ${who}: the window's frame ${shown.pixelHash}, the slot's ${slotPixels}; render-back's ${s.back.pixelHash}`);
  if (shown.pixelHash === s.back.pixelHash) return [];
  if (framesPainting(report, layer).length === 0) {
    return [{ kind: 'unpainted', text: `${what} is not painted: the window's frame (pixel hash ${shown.pixelHash}) is not render-back's (${s.back.pixelHash}), and ${inItsPlace(report, layer)}` }];
  }
  return [{ kind: 'differs', text: `${what}: the window's frame (pixel hash ${shown.pixelHash}) is not render-back's frame of revision ${s.p.rev} (${s.back.pixelHash}): ${howTheyDiffer(shown.image, s.back.image)}; ${inItsPlace(report, layer)}` }];
}

