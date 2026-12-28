import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { expect } from 'vitest';
import { Chrome, Script, arr, isObject, obj, presented, putEvidence, runShow, scenario, serve, sha256, show, str, type JsonObject } from '../549/helpers.ts';
import { MARGINS, storeHoldingFixture } from '../3989/helpers.ts';
import { decodePng, type Image } from '../467/helpers.ts';
import { manifestOf } from '../1042/helpers.ts';

export const AC = { 1: 'AC1 #5680.b507ac25', 2: 'AC2 #5680.7e0435ed', 3: 'AC3 #5680.d2378af1' } as const;
export const PLANTED = 'web_ships_image_marks_alone';
export const SIZE: [number, number] = [320, 180];
const DOC = '01JB5680D00000000000000001';

function storeFixture(evidence: string, scratch: string): string {
  const flat = storeHoldingFixture(scratch);
  const [name] = readdirSync(flat);
  return putEvidence(evidence, readFileSync(join(flat, name!)));
}

const framedDocument = (asset: string): JsonObject => ({
  format: 1, id: DOC, profile: 'figure', title: 'One nine-slice frame', description: 'One picture cut in nine over the whole canvas, for the #5680 tests.',
  size: [...SIZE], camera: 'cam', transport: { span: '1s', frame_rate: [30, 1] },
  assets: { plate: { sha256: asset, license: { id: 'CC0-1.0', terms: 'Public domain dedication.', shareable: true, credit: 'Made by the #5680 acceptance tests at test time.' } } },
  items: {
    cam: { id: 'cam', kind: 'camera@1', name: 'Camera', order: 'a0', params: { projection: 'orthographic', target: [SIZE[0] / 2, SIZE[1] / 2, 0], view_width: SIZE[0] } },
    plate: { id: 'plate', kind: 'nine_patch@1', name: 'Plate', role: 'part', order: 'a1', params: { asset, box: [0, 0, ...SIZE], margins: { ...MARGINS } } },
  },
});

export interface Exported { asset: string; out: string; liveView: Image }

export async function exportFramed(bin: string, temp: () => string, what: string, planted?: typeof PLANTED): Promise<Exported> {
  const evidence = temp();
  const asset = storeFixture(evidence, temp());
  const out = join(temp(), 'bundle');
  const s = new Script();
  s.add({ call: 'deep_show', session: 'sess-549', doc: DOC, document: framedDocument(asset), include: ['issues'] });
  const viewed = s.add({ call: 'eval', doc: DOC, t: 0, pixels: true });
  const exported = s.add({ call: 'export', doc: DOC, out, video: { codec: 'web' } });
  const r = await runShow(bin, { ...scenario({ evidence, docs: [{ id: DOC }], calls: s.calls }), ...(planted ? { planted } : {}) }, what);
  presented(r[0], `${what}: the document`);
  expect(r[exported]!['outcome'], `${what}: the web export delivers the bundle: ${show(r[exported], 2500)}`).toBe('exported');
  const shot = obj(arr(r[viewed]!['snapshots'], `${what}: eval's snapshots`)[0], `${what}: eval's snapshot`);
  const sha = str(shot['sha256'], `${what}: eval's snapshot's sha256`);
  return { asset, out, liveView: decodePng(readFileSync(join(evidence, sha.slice(0, 2), sha.slice(2)))) };
}

export function imageFailures({ asset, out }: Exported, what: string): string[] {
  const index = manifestOf(out, what);
  const images = arr(index.raw['images'], `${what}: the index's images`);
  const rows = images.filter(isObject).filter((i) => i['source'] === asset);
  if (rows.length === 0) return [`the bundle's images has no row for the plate's picture ${asset}; it lists ${show(images, 600)}`];
  if (images.length !== 1) return [`the bundle's images lists ${images.length} rows where the document's one picture is ${asset}: ${show(images, 600)}`];
  const level = str(rows[0]!['level'], `${what}: the images row's level`);
  const file = index.files.find((f) => f.keyed === level);
  if (!file) return [`the images row of ${asset} names the level ${level}, which is no file of the bundle`];
  const path = join(out, file.path);
  if (!existsSync(path)) return [`the bundle lists ${file.path} for the level ${level} and holds no such file`];
  if (sha256(readFileSync(path)) !== file.sha256) return [`the bundle's ${file.path}, the level ${level}, isn't the bytes its index names`];
  return [];
}

export async function playerPicture(out: string, closing: (stop: () => Promise<void> | void) => void, what: string): Promise<Image> {
  const served = await serve(out);
  closing(() => served.stop());
  const chrome = await Chrome.open();
  closing(() => chrome.close());
  const tab = await chrome.open(`${served.origin}/index.html`);
  await tab.send('Emulation.setScrollbarsHidden', { hidden: true });
  await tab.send('Emulation.setDeviceMetricsOverride', { width: SIZE[0], height: 2 * SIZE[1], deviceScaleFactor: 1, mobile: false });
  await tab.mustBeReady(what);
  const box = await tab.evaluate<number[]>(`(async () => {
    for (let k = 0; k < 2; k++) await new Promise((drawn) => requestAnimationFrame(drawn));
    const r = document.querySelector('deep-player canvas').getBoundingClientRect();
    return [r.left, r.top, r.width, r.height];
  })()`);
  expect(box, `${what}: the player's canvas stands at one screen px to a canvas px`).toEqual([0, 0, ...SIZE]);
  const shot = await tab.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false, clip: { x: 0, y: 0, width: SIZE[0], height: SIZE[1], scale: 1 } }, 180_000);
  return decodePng(Buffer.from(String(shot['data'] ?? ''), 'base64'));
}
