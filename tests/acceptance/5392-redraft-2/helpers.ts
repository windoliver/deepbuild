import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect } from 'vitest';
import { arr, exportWeb, manifestOf, obj, receiptOf } from '../1042/helpers.ts';
import { decodePng, isObject, type JsonObject, type JsonValue } from '../1042/judges.ts';
import { blocked, type Browser } from '../1042/web.ts';
import { flatPlate, heightmapPlate, payload, sha256, stripsHeightmap, type Picture, type Plate } from '../5328/helpers.ts';

export const AC = '#5392.a5601906';
export const DOC = { heightmap: '01JB5392D00000000000000001', flat: '01JB5392D00000000000000002' } as const;
export const FLAT_HEIGHT = 3;

export function storeHolding(evidence: string, bytes: Buffer): string {
  const sha = sha256(bytes);
  mkdirSync(join(evidence, sha.slice(0, 2)), { recursive: true });
  writeFileSync(join(evidence, sha.slice(0, 2), sha.slice(2)), bytes);
  return sha;
}

const plateDoc = (id: string, title: string, plate: Plate): JsonObject => ({ ...payload(title, plate), id });

export function exportHeightmapPlate(show: string, evidence: string, out: string): string {
  const sha = storeHolding(evidence, stripsHeightmap());
  const reply = exportWeb(show, evidence, plateDoc(DOC.heightmap, 'A heightmap plate in the web player', heightmapPlate(sha)), out, 'the heightmap plate exported to the web');
  receiptOf(reply, out, 'the heightmap plate exported to the web');
  const held = manifestOf(out, "the heightmap plate's bundle").files.filter((f) => f.keyed === sha);
  expect(held.length, `the bundle holds the heightmap ${sha} in its store`).toBe(1);
  return sha;
}

export function exportFlatPlate(show: string, evidence: string, out: string): void {
  const reply = exportWeb(show, evidence, plateDoc(DOC.flat, 'A flat plate in the web player', flatPlate(FLAT_HEIGHT)), out, 'the flat plate exported to the web');
  receiptOf(reply, out, 'the flat plate exported to the web');
}

const MANIFEST = /(<script type="application\/json" id="deep-bundle">)([\s\S]*?)(<\/script>)/;
export function bundleWithoutFile(out: string, to: string, sha: string): void {
  cpSync(out, to, { recursive: true });
  const listed = manifestOf(to, 'the copied bundle').files.find((f) => f.keyed === sha);
  expect(listed, `the copied bundle lists ${sha}`).toBeTruthy();
  const page = readFileSync(join(to, 'index.html'), 'utf8');
  const raw = obj(JSON.parse(MANIFEST.exec(page)![2]!) as JsonValue, 'the copied bundle: the manifest');
  raw['files'] = arr(raw['files'], "the copied bundle: the manifest's files").filter((f) => !(isObject(f) && f['path'] === listed!.path));
  writeFileSync(join(to, 'index.html'), page.replace(MANIFEST, (_all, open: string, _old: string, close: string) => `${open}${JSON.stringify(raw).replaceAll('</', '<\\/')}${close}`));
  rmSync(join(to, listed!.path));
}

export async function playedFrame(browser: Browser, url: string, what: string): Promise<Picture | string> {
  const page = await browser.page(url);
  try {
    await page.ready(what, 300_000);
    const canvas = await page.canvas(0);
    if (!canvas) return `${what}: the page has no canvas`;
    const image = decodePng(canvas.png);
    if (image.rgba.every((v, i) => i % 4 !== 3 || v === 0)) blocked(`the browser read back no pixels of ${what}'s WebGPU canvas (every pixel transparent). Unblock: run on a Mac whose headless Chrome reads WebGPU canvases`);
    return { width: image.width, height: image.height, red: (x, y) => image.rgba[(y * image.width + x) * 4]! };
  } catch (e) {
    if ((e as Error).message.startsWith('BLOCKED')) throw e;
    return `${what}: ${(e as Error).message}`;
  } finally {
    await page.close();
  }
}
