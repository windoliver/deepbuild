import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { putPng } from '../393/helpers.ts';
import { isObject, openCore, REPO, sha256, type Json, type JsonObject } from './core.ts';
import type { Run } from './scenarios.ts';

export const BASE = '83767385a3ea4a6855901092470f77b7517cccaf';
export const PLATFORM = `${process.platform}-${process.arch}`;
export const RECORD = fileURLToPath(new URL(`./base-pictures.${PLATFORM}.json`, import.meta.url));
export const RECORD_COMMAND = 'DEEP_BIN_DIR=<the merge base\'s build> node node_modules/vitest/vitest.mjs run --config tests/acceptance/4213-redraft-ac3b/vitest.record.config.ts';

export interface LayerPicture { doc: string; layer: string; picture: string | null }
export interface Presented { line: number; doc: string; rev: number | null; layers: LayerPicture[] }
export interface Played { name: string; lines: string[]; presented: Presented[] }
export interface Recorded { commit: string; platform: string; core: string; command: string; runs: Played[] }

function presentedOf(line: number, p: JsonObject): Presented {
  const layers = Array.isArray(p['layers']) ? p['layers'] : [];
  return {
    line,
    doc: String(p['doc']),
    rev: typeof p['rev'] === 'number' ? p['rev'] : null,
    layers: layers.filter((l): l is JsonObject => isObject(l) && typeof l['layer'] === 'string' && typeof l['doc'] === 'string')
      .map((l) => ({ doc: String(l['doc']), layer: String(l['layer']), picture: typeof l['picture'] === 'string' ? l['picture'] : null })),
  };
}

export async function playRun(run: Run): Promise<Played> {
  const core = openCore();
  try {
    for (const png of run.assets) await putPng(core.evidence, png);
    const lines: string[] = [];
    const presented: Presented[] = [];
    const send = async (line: JsonObject): Promise<JsonObject> => {
      const n = lines.length + 1;
      const world = line['world'];
      const sent: JsonObject = isObject(world) ? { world: { ...world, evidence: core.evidence } } : line;
      lines.push(sha256(JSON.stringify(sent).split(core.evidence).join('<evidence>').split(REPO).join('<repo>')).slice(0, 16));
      const answer = await core.send(sent, `line ${n} of ${run.name}`);
      if (isObject(world) && answer['ok'] !== true) throw Error(`BLOCKED: the canvas core refused the world at line ${n} of ${run.name}: ${JSON.stringify(answer).slice(0, 600)}`);
      const shown = answer['presented'];
      if (isObject(shown)) presented.push(presentedOf(n, shown));
      return answer;
    };
    await run.play(send, core.evidence);
    return { name: run.name, lines, presented };
  } finally {
    await core.close();
  }
}

export function readRecord(): Recorded {
  if (!existsSync(RECORD)) throw Error(`BLOCKED: no record of the merge base's pictures on ${PLATFORM} at ${RECORD}; record it in a checkout of this branch with: ${RECORD_COMMAND}`);
  let recorded: Json;
  try { recorded = JSON.parse(readFileSync(RECORD, 'utf8')) as Json; } catch (error) { throw Error(`BLOCKED: ${RECORD} isn't JSON: ${(error as Error).message}`); }
  if (!isObject(recorded) || recorded['commit'] !== BASE || recorded['platform'] !== PLATFORM || !Array.isArray(recorded['runs'])) {
    throw Error(`BLOCKED: ${RECORD} is no record of ${BASE.slice(0, 9)} on ${PLATFORM}: ${JSON.stringify(recorded).slice(0, 300)}`);
  }
  return recorded as unknown as Recorded;
}

const at = (p: Presented): string => `the presented of line ${p.line} (doc ${p.doc} at rev ${String(p.rev)})`;
const named = (l: LayerPicture): string => `writer layer "${l.layer}" of doc ${l.doc}`;
const same = (a: LayerPicture) => (b: LayerPicture): boolean => a.doc === b.doc && a.layer === b.layer;

export interface Compared { blocked: string | null; differences: string[]; compared: number }

export function compareRun(base: Played | undefined, now: Played): Compared {
  if (!base) return { blocked: `the record holds no run named ${now.name}`, differences: [], compared: 0 };
  const off = Math.max(base.lines.length, now.lines.length);
  for (let i = 0; i < off; i++) {
    if (base.lines[i] !== now.lines[i]) return { blocked: `line ${i + 1} of ${now.name} isn't the line the merge base was sent there, so the presented revisions after it aren't the record's`, differences: [], compared: 0 };
  }
  const baseAt = new Map(base.presented.map((p) => [p.line, p]));
  const nowAt = new Map(now.presented.map((p) => [p.line, p]));
  const differences: string[] = [];
  let compared = 0;
  for (const p of now.presented) {
    const b = baseAt.get(p.line);
    for (const l of p.layers) {
      const was = b?.layers.find(same(l));
      if (!b) differences.push(`${named(l)} in ${at(p)} has no picture of the merge base's to equal: the merge base presented nothing at that line`);
      else if (!was) differences.push(`${named(l)} in ${at(p)} is in no writer layer of the merge base's presented there`);
      else if (was.picture !== l.picture) differences.push(`${named(l)} in ${at(p)} has picture ${String(l.picture)}, where the merge base's is ${String(was.picture)}`);
      else compared++;
    }
    for (const l of b?.layers ?? []) {
      if (l.doc === b!.doc && !p.layers.some(same(l))) differences.push(`${named(l)}, the presented document's own, is missing from ${at(p)}, where the merge base's picture is ${String(l.picture)}`);
    }
  }
  for (const b of base.presented) {
    if (!nowAt.has(b.line)) differences.push(`line ${b.line} presented nothing, where the merge base presented doc ${b.doc} at rev ${String(b.rev)} with ${b.layers.map(named).join(', ')}`);
  }
  return { blocked: null, differences: differences.map((d) => `on ${now.name}, ${d}`), compared };
}

export function changedLayers(base: Played): number {
  const pictures = new Map<string, Set<string | null>>();
  for (const p of base.presented) for (const l of p.layers) {
    const key = `${l.doc}\u0000${l.layer}`;
    pictures.set(key, (pictures.get(key) ?? new Set()).add(l.picture));
  }
  return [...pictures.values()].filter((s) => s.size > 1).length;
}

export function withOnePictureAltered(played: Played): { altered: Played; layer: string } | null {
  const copy = JSON.parse(JSON.stringify(played)) as Played;
  for (const p of copy.presented) for (const l of p.layers) {
    if (typeof l.picture !== 'string') continue;
    l.picture = sha256(`altered ${l.picture}`);
    return { altered: copy, layer: `writer layer "${l.layer}" of doc ${l.doc}` };
  }
  return null;
}
