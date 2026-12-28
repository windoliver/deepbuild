import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { REPO, finalCall, isObject, realtimeCall, writeJson, type JsonObject, type JsonValue, type Size } from '../2773/helpers.ts';
import { CASTLE, CASTLE_LOOK, CASTLE_PACKS } from '../422/helpers.ts';
import { STORYBOOK, STORYBOOK_LOOK } from '../6093/helpers.ts';
import { bareGlowGallery, lacqueredGlowGallery } from './fixtures.ts';

const readJson = (path: string): JsonObject => JSON.parse(readFileSync(join(REPO, path), 'utf8')) as JsonObject;
interface CorpusDocument { doc: JsonObject; look?: JsonObject; packs?: string[]; traced?: true }
export const CORPUS: Record<string, CorpusDocument> = {
  castle: { doc: readJson(CASTLE), look: readJson(CASTLE_LOOK), packs: CASTLE_PACKS },
  storybook_castle: { doc: readJson(STORYBOOK), look: readJson(STORYBOOK_LOOK) },
  surfaces: { doc: readJson('packs/examples/surfaces.json'), look: readJson(CASTLE_LOOK) },
  oracle_emissive_blocker: { doc: readJson('parity/oracle/emissive-blocker.json'), traced: true },
  oracle_metal_rough_grid: { doc: readJson('parity/oracle/metal-rough-grid.json') },
  bare_glow_gallery: { doc: bareGlowGallery, traced: true },
  lacquered_glow_gallery: { doc: lacqueredGlowGallery, traced: true },
};

export interface CorpusFrame { document: string; path: 'raster' | 'final'; call: JsonObject }
export function corpusFrames(dir: string): CorpusFrame[] {
  return Object.entries(CORPUS).flatMap(([document, { doc, look, packs, traced }]) => {
    const drawn = { doc: writeJson(dir, document, doc), size: doc['size'] as Size, assets: {} };
    const raster = { ...realtimeCall(drawn), ...(look ? { look } : {}), ...(packs ? { packs } : {}) };
    return [{ document, path: 'raster', call: raster }, ...(traced ? [{ document, path: 'final', call: finalCall(drawn, { samples: 16 }) } as const] : [])];
  });
}

const above0 = (v: JsonValue | undefined): boolean => (Array.isArray(v) ? v.slice(0, 3).some(above0) : typeof v === 'number' ? v > 0 : isObject(v));
export function glowsUnderACoat(document: string): boolean {
  return Object.values(CORPUS[document]!.doc['items'] as JsonObject).some((item) => {
    const params = isObject(item) && item['kind'] === 'material@1' && isObject(item['params']) ? item['params'] : {};
    return above0(params['coat']) && above0(params['emission']) && above0(params['emission_strength'] ?? 1);
  });
}
