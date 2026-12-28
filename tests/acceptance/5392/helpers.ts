import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect } from 'vitest';
import { REPO, blocked, exportOnce, play, putEvidence, webReceiptOf, type JsonObject, type Played } from '../172/helpers.ts';
import { payload, readFrame, sha256, stripsHeightmap, type Picture, type Plate } from '../5328/helpers.ts';

export const AC = { plays: '#5392.a5601906', ownTest: '#5392.6c3aa6cd' } as const;
export const TIMEOUT = 3_600_000;

const docId = (k: number): string => `01JB5392D${String(k).padStart(17, '0')}`;
export const DOCS = { heightmap: docId(1), flat: docId(2) } as const;

export function heightmapInStore(evidence: string): string {
  const png = stripsHeightmap();
  const sha = putEvidence(evidence, png);
  expect(sha, 'the store names the heightmap by its SHA-256').toBe(sha256(png));
  return sha;
}

export function plateDoc(id: string, plate: Plate): JsonObject {
  return { ...payload(`Terrain plate ${id}`, plate), id };
}

export function exportPlate(bin: string, evidence: string, doc: JsonObject, out: string, what: string): void {
  webReceiptOf(exportOnce(bin, evidence, doc, out, what), what);
}

export async function shownFrame(p: Played, what: string): Promise<Picture> {
  await p.tab.mustBeReady(what);
  const copied = await p.tab.evaluate<{ cw: number; ch: number; url: string; drawn: number; opaque: number }>(`(async () => {
    const player = document.querySelector('deep-player'); const c = player.querySelector('canvas');
    const before = (await player.probe()).frames;
    player.currentTime = 1.5; player.currentTime = 1; const url = c.toDataURL('image/png');
    const drawn = (await player.probe()).frames - before;
    const img = new Image(); img.src = url;
    const decoded = await img.decode().then(() => true, () => false);
    let opaque = 0;
    if (decoded) {
      const back = document.createElement('canvas'); back.width = c.width; back.height = c.height;
      const g = back.getContext('2d'); g.drawImage(img, 0, 0); const px = g.getImageData(0, 0, c.width, c.height).data;
      for (let i = 3; i < px.length; i += 4) if (px[i] > 0) opaque += 1;
    }
    return { cw: c.width, ch: c.height, url, drawn, opaque }; })()`);
  expect(copied.drawn, `${what}: the player draws a frame on each seek`).toBe(2);
  expect([copied.cw, copied.ch], `${what}: the player's canvas is the document's size`).toEqual([320, 240]);
  if (copied.opaque === 0) blocked(`${what}: the player drew its frame but its WebGPU canvas reads back with no pixel set (toDataURL in the drawing task, the canvas's alpha mode is opaque); this Chrome can't show the frame to a test. Unblock: run on a machine whose headless Chrome reads back its WebGPU canvas, such as the Mac`);
  const bytes = Buffer.from(copied.url.slice(copied.url.indexOf(',') + 1), 'base64');
  const dir = mkdtempSync(join(tmpdir(), 'deep-5392-shot-'));
  try {
    const hash = sha256(bytes);
    writeFileSync(join(dir, `${hash}.png`), bytes);
    return readFrame(dir, hash, `${what}: the player's canvas`);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

export async function playedFrame(folder: string, what: string, keep: (p: Played) => Played): Promise<Picture> {
  const p = keep(await play(folder, { viewport: [960, 720] }));
  return shownFrame(p, what);
}

export interface CargoTests { status: number | null; ran: number; failed: number; tail: string }
export function cargoTests(filter: string): CargoTests {
  const r = spawnSync('cargo', ['test', '--locked', '-p', 'deep-player', filter], {
    cwd: REPO, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024,
    env: { ...process.env, CARGO_INCREMENTAL: process.env['CARGO_INCREMENTAL'] ?? '0', CARGO_PROFILE_DEV_DEBUG: process.env['CARGO_PROFILE_DEV_DEBUG'] ?? '0' },
  });
  return testsOf(r.status, `${r.stdout ?? ''}\n${r.stderr ?? ''}`);
}
export function testsOf(status: number | null, text: string): CargoTests {
  let ran = 0;
  let failed = 0;
  for (const m of text.matchAll(/test result: \w+\. (\d+) passed; (\d+) failed/g)) { ran += Number(m[1]) + Number(m[2]); failed += Number(m[2]); }
  return { status, ran, failed, tail: text.slice(-3000) };
}
export function ownTestFailures(t: CargoTests): string[] {
  return [
    ...(t.status === 0 ? [] : [`cargo test exits ${String(t.status)}, not 0`]),
    ...(t.ran >= 1 ? [] : ['it runs no test whose name contains heightmap']),
    ...(t.failed === 0 ? [] : [`${t.failed} of its tests fail`]),
  ];
}
