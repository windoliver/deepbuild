import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect } from 'vitest';
import {
  FULL, TIMEOUT, arr, failsNaming, filesUnder, frameHashOf, hex64, inconclusive, int, mentions, none, obj, pageExport, pageReceiptOf,
  present, presented, putEvidence, refusedUnwritten, runShow, scenarioOf, sha256, show, str, useShow, useTemp, REPO,
  type JsonObject, type JsonValue, type Size,
} from '../169/helpers.ts';
import { Server, webExport, webReceiptOf } from '../172/helpers.ts';
import { bgra, blake3, decodePng } from '../501/helpers.ts';
import { GREY_SKY, SUN, boxGltf, camera, material, png } from '../1729/helpers.ts';
import { madeByOf } from './html.ts';

export {
  FULL, TIMEOUT, failsNaming, filesUnder, frameHashOf, inconclusive, mentions, none, obj, pageReceiptOf, refusedUnwritten, sha256, show, useShow,
  useTemp, webReceiptOf, REPO, Server,
};
export type { JsonObject, JsonValue };
export * from './html.ts';

export const AC = {
  1: 'AC1 #904.6e5dd476',
  2: 'AC2 #904.87114eb2',
  3: 'AC3 #904.5b9b53a1',
  4: 'AC4 #904.8984b827',
  5: 'AC5 #904.c80fdd18',
  6: 'AC6 #904.a3d5a6a7',
  7: 'AC7 #904.ce576d10',
  8: 'AC8 #904.ec75db91',
  9: 'AC9 #904.81cad949',
  10: 'AC10 #904.5c4009b3',
  11: 'AC11 #904.7dc33026',
} as const;

export const PLANTED = {
  relativeImage: 'share_relative_image',
  unescaped: 'share_unescaped',
  emptyStill: 'share_empty_still_allowed',
  readsAiField: 'share_reads_ai_field',
} as const;

export const CARD: Size = [1200, 630];
export const URL = 'https://cards.example.test/pieces/lamp/';
export const IMAGE = `${URL}share.png`;
export const TITLE = 'A lamp that turns';
export const DESCRIPTION = 'A block slides across the page, then the camera pans away from it.';
export const SHARE: JsonObject = { url: URL, title: TITLE, description: DESCRIPTION };

export function wantCard(s: { title: string; description: string; url?: string }): Record<string, string> {
  const base: Record<string, string> = { title: s.title, description: s.description, 'og:title': s.title, 'og:description': s.description, 'og:type': 'website' };
  if (!s.url) return { title: s.title, description: s.description };
  return {
    ...base, 'og:url': s.url, 'og:image': `${s.url}share.png`, 'og:image:width': String(CARD[0]), 'og:image:height': String(CARD[1]),
    'twitter:card': 'summary_large_image',
  };
}
export const IMAGE_TAGS = ['og:image', 'og:image:width', 'og:image:height', 'og:url'] as const;

const ulid = (k: number): string => `01JB904D${String(k).padStart(18, '0')}`;
export const DOC = { lamp: ulid(1), shop: ulid(2), shopAi: ulid(3) } as const;

export type Codec = 'web' | 'page';
export const shareExport = (codec: Codec, doc: string, out: string, share: JsonObject | null): JsonObject =>
  ({ ...(codec === 'web' ? webExport(doc, out) : pageExport(doc, out)), ...(share ? { share } : {}) });
export const stillCall = (doc: string, out: string, still: JsonObject, size: Size = CARD): JsonObject =>
  ({ call: 'export', doc, out, video: { codec: 'png_seq' }, size, frame_rate: [30, 1], range: { still } });

export function useRun(): { bin: () => string; dir: () => string } {
  const shows = useShow([FULL]);
  const temp = useTemp();
  return { bin: () => shows(FULL), dir: temp };
}
export interface Shared { reply: JsonObject; out: string }
export function exportShare(bin: string, evidence: string, document: JsonObject, codec: Codec, share: JsonObject | null, out: string, what: string, planted?: string): Shared {
  const [reply] = runCalls(bin, evidence, [document], [shareExport(codec, String(document['id']), out, share)], what, planted);
  return { reply: reply!, out };
}
export function canonicalStill(bin: string, evidence: string, document: JsonObject, still: JsonObject, out: string, what: string): string {
  const [reply] = runCalls(bin, evidence, [document], [stillCall(String(document['id']), out, still)], what);
  return frameHashOf(reply, what);
}

export function runCalls(bin: string, evidence: string, documents: JsonObject[], calls: JsonObject[], what: string, planted?: string): JsonObject[] {
  const ids = documents.map((d) => String(d['id']));
  const r = runShow(bin, scenarioOf({ evidence, docs: ids, calls: [...documents.map((d, i) => present(ids[i]!, d)), ...calls], ...(planted ? { planted } : {}) }), what);
  documents.forEach((_, i) => presented(r[i], `${what}: ${ids[i]} shown`));
  return r.slice(documents.length);
}

export function receiptOf(codec: Codec, reply: JsonObject | undefined, what: string): JsonObject {
  return codec === 'web' ? webReceiptOf(reply, what).raw : pageReceiptOf(reply, what).raw;
}

export interface ShareReceipt { still: string; index_bytes: number; tags: string[]; warnings: string[]; model_made: JsonValue[] | null; raw: JsonObject }
export function shareReceiptOf(receipt: JsonObject, what: string): ShareReceipt {
  const s = obj(receipt['share'], `${what}: receipt.share`);
  const strings = (v: JsonValue | undefined, w: string): string[] => arr(v, w).map((x, i) => str(x, `${w}[${i}]`));
  return {
    still: hex64(s['still'], `${what}: receipt.share.still`), index_bytes: int(s['index_bytes'], `${what}: receipt.share.index_bytes`),
    tags: strings(s['tags'], `${what}: receipt.share.tags`), warnings: strings(s['warnings'] ?? [], `${what}: receipt.share.warnings`),
    model_made: Array.isArray(s['model_made']) ? s['model_made'] : null, raw: s,
  };
}

export function indexOf(out: string, what: string): Buffer {
  const path = join(out, 'index.html');
  expect(existsSync(path), `${what}: the export wrote index.html`).toBe(true);
  return readFileSync(path);
}
export interface Still { bytes: Buffer; sha256: string; pixels: string; width: number; height: number }
export function sharePng(out: string, what: string): Still {
  const path = join(out, 'share.png');
  expect(existsSync(path), `${what}: the export wrote share.png beside index.html; the folder holds ${[...filesUnder(out).keys()].filter((f) => !f.includes('/')).join(', ')}`).toBe(true);
  const bytes = readFileSync(path);
  const img = decodePng(bytes);
  return { bytes, sha256: sha256(bytes), pixels: blake3(bgra(img)), width: img.width, height: img.height };
}

export function receiptFailures(share: ShareReceipt, out: string, keys: readonly string[], what: string): string[] {
  const f: string[] = [];
  const index = readFileSync(join(out, 'index.html'));
  const still = readFileSync(join(out, 'share.png'));
  if (share.still !== sha256(still)) f.push(`${what}: receipt.share.still is ${share.still}, share.png's SHA-256 is ${sha256(still)}`);
  if (share.index_bytes !== index.length) f.push(`${what}: receipt.share.index_bytes is ${share.index_bytes}, index.html is ${index.length} bytes`);
  for (const k of keys) if (!share.tags.includes(k)) f.push(`${what}: receipt.share.tags ${JSON.stringify(share.tags)} lacks ${k}`);
  return f;
}

export const FLICKS = 705_600_000;
export function namesTime(reply: JsonValue | undefined, seconds: number): boolean {
  const forms = [`${seconds}s`, `${seconds.toFixed(1)}s`, String(Math.round(seconds * FLICKS)), `00:00:${String(Math.floor(seconds)).padStart(2, '0')}`];
  return forms.some((x) => mentions(reply, x));
}

const order = (k: number): string => `a${String(k).padStart(4, '0')}`;
const rect = (id: string, box: [number, number, number, number], role: string, k: number): JsonObject =>
  ({ id, kind: 'rect@1', name: id, role: 'part', order: order(k), params: { box, paint: { fill: { role } } }, at: { pos: [0, 0, 0] } });
const held = (target: string, keys: [string, number][]): JsonObject =>
  ({ target, type: 'f32', keys: Object.fromEntries(keys.map(([t, value], i) => [`k${i}`, { t, value, interp: 'hold' }])) });

export const LAMP = { turn: 'turn', turnAt: 1.5, onScreenAt: 1, emptyAt: 3 } as const;
export function lampDoc(): JsonObject {
  const [w, h] = CARD;
  const items = [
    { id: 'cam', kind: 'camera@1', name: 'Camera', order: 'a0000cam', params: { projection: 'orthographic', target: [w / 2, h / 2, 0], view_width: w } },
    rect('block', [100, 100, 400, 300], 'accent', 1),
    rect('band', [0, 420, w, 210], 'ink', 2),
  ];
  return {
    format: 1, id: DOC.lamp, profile: 'figure', title: 'The lamp', description: 'The lamp: a piece the #904 acceptance tests share as a card.', size: CARD,
    camera: 'cam', items: Object.fromEntries(items.map((i) => [String(i['id']), i])),
    transport: { span: '4s', frame_rate: [30, 1] },
    channels: {
      slide: held('items/block/params/box/0', [['0s', 100], [`${LAMP.turnAt}s`, 700]]),
      pan: held('items/cam/params/target/0', [['0s', w / 2], [`${LAMP.emptyAt}s`, 20_000]]),
    },
    markers: { [LAMP.turn]: { kind: 'section', t: `${LAMP.turnAt}s`, name: 'Turn' } },
  };
}

export interface MadeBy { tool: string; version: string; model: string; prompt: string }
export const TEXTURE_MADE_BY: MadeBy = { tool: 'deep-image-job', version: '2.1.0', model: 'test-diffusion-xl', prompt: 'a brass lamp shade, secret prompt words' };
export const MESH_MADE_BY: JsonObject = { tool: 'mesh-import', version: '0.9.4', input: 'shade.blend', synthetic: false };
const LICENSE: JsonObject = { id: 'CC0-1.0', terms: 'Public domain dedication.', shareable: true, credit: 'Made by the #904 acceptance tests at test time.' };

export interface Shop { doc: JsonObject; texture: string; mesh: string }
export function shopDoc(evidence: string, o: { ai?: boolean } = {}): Shop {
  const texture = putEvidence(evidence, png(64, 64, [200, 160, 40, 255]));
  const mesh = putEvidence(evidence, boxGltf([0.6, 0.6, 0.6]));
  const items: Record<string, JsonObject> = {
    cam: camera([0, 0.75, 3], [0, 0.75, 0]), sky: GREY_SKY, sun: SUN,
    paper: material({ base_color: [1, 1, 1, 1], unlit: true, maps: { base_color: texture } }),
    grey: material({ base_color: [0.5, 0.5, 0.5, 1] }),
    panel: { kind: 'slab@1', params: { size: [1.6, 1.2, 0.02], uv0: { planar: { axis: 'z' } }, uv_scale: 1 }, at: { pos: [-0.5, 0.75, 0] }, material: 'paper' },
    shade: { kind: 'mesh.asset@1', params: { sha256: mesh, node: { scene: 0 } }, at: { pos: [0.9, 0.5, 0] }, material: 'grey' },
  };
  let k = 0;
  const withIds: JsonObject = {};
  for (const [id, item] of Object.entries(items)) withIds[id] = { id, name: id, order: order(k++), ...item };
  const { prompt, ...made } = TEXTURE_MADE_BY;
  return {
    texture, mesh,
    doc: {
      format: 1, id: o.ai ? DOC.shopAi : DOC.shop, profile: 'scene', title: 'The lamp shop', description: 'The lamp shop: a textured panel and an imported shade.',
      size: [640, 360], camera: 'cam', transport: { span: '2s' }, requires: { modules: { scene3d: '^1' }, kinds: ['material@1.1'] },
      ...(o.ai ? { data: { ai: ['none'] } } : {}),
      assets: {
        texture: { sha256: texture, kind: 'image', license: LICENSE, made_by: { ...made, prompt, input: 'a text prompt', synthetic: true } },
        shade: { sha256: mesh, kind: 'mesh', license: LICENSE, made_by: MESH_MADE_BY },
      },
      items: withIds,
    },
  };
}

export function madeByFailures(html: string, share: ShareReceipt, shop: Shop, what: string): string[] {
  const list = madeByOf(html);
  const f: string[] = [];
  const tex = `the texture ${shop.texture}`;
  if (!list.found) return [`${what}: the index page has no model-made list (data-deep-made-by), so ${tex} is not listed`];
  if (list.at < list.lastCardTag) f.push(`${what}: the model-made list (byte ${list.at}) comes before the card's last tag (byte ${list.lastCardTag})`);
  const hits = list.entries.filter((e) => e.sha256 === shop.texture);
  if (hits.length !== 1) f.push(`${what}: the list holds ${list.entries.length} model-made assets and ${hits.length} entries for ${tex}, not one`);
  for (const e of hits) for (const [k, v] of [['tool', TEXTURE_MADE_BY.tool], ['version', TEXTURE_MADE_BY.version], ['model', TEXTURE_MADE_BY.model]] as const)
    if (!e.text.includes(v)) f.push(`${what}: the entry for ${tex} doesn't name its ${k} ${v}: ${JSON.stringify(e.text)}`);
  if (list.entries.some((e) => e.sha256 === shop.mesh)) f.push(`${what}: the list holds an entry for the hand-imported mesh ${shop.mesh}`);
  if (html.includes(TEXTURE_MADE_BY.prompt)) f.push(`${what}: the index page carries ${tex}'s prompt`);
  if (share.model_made === null) f.push(`${what}: receipt.share.model_made is not a list, so it doesn't name ${tex}`);
  else {
    if (!share.model_made.some((e) => mentions(e, shop.texture))) f.push(`${what}: receipt.share.model_made ${show(share.model_made, 600)} doesn't name ${tex}`);
    if (share.model_made.some((e) => mentions(e, shop.mesh))) f.push(`${what}: receipt.share.model_made names the hand-imported mesh ${shop.mesh}`);
    if (mentions(share.model_made, TEXTURE_MADE_BY.prompt)) f.push(`${what}: receipt.share.model_made carries ${tex}'s prompt`);
  }
  return f;
}
