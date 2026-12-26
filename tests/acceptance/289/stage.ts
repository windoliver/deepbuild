import { material, sessionDoc, sun } from '../438/helpers.ts';
import { LICENSE, type JsonObject } from './helpers.ts';

export interface Cast { asset: string; node: string | { scene: number }; at: [number, number, number]; extra?: JsonObject }
export interface Playing { title: string; assets: Record<string, string>; clip: { asset: string; animation: string }; cast: Record<string, Cast>; stage: Record<string, JsonObject> }

export function playingDoc(p: Playing): JsonObject {
  const items = Object.fromEntries(Object.entries(p.cast).map(([id, c]): [string, JsonObject] => [id, { kind: 'mesh.asset@1', params: { sha256: p.assets[c.asset]!, node: c.node }, at: { pos: c.at }, ...(c.extra ?? {}) }]));
  return sessionDoc(p.title, { ...p.stage, ...items }, {
    assets: Object.fromEntries(Object.entries(p.assets).map(([id, sha256]) => [id, { sha256, kind: 'mesh', license: LICENSE }])),
    clips: { [p.clip.animation]: { from_asset: { ...p.clip } } },
    placements: Object.fromEntries(Object.keys(p.cast).map((id) => [`${id}_plays`, { clip: p.clip.animation, slots: { item: id }, start: '0s', repeat: { count: 1, mode: 'wrap' }, rate: 1, influence: 1, blend: 'replace' }])),
  });
}

export const unshadowed = (): JsonObject => { const light = sun(3); return { ...light, params: { ...(light['params'] as JsonObject), shadow: false } }; };
export const clay = (): JsonObject => material([0.7, 0.5, 0.35], 0.6);
