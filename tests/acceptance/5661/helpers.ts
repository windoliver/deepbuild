import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, expect } from 'vitest';
import {
  DOC, FULL, type JsonObject, type JsonValue, putEvidence, runShow, scenario, present, presented, useShow,
} from '../501/helpers.ts';
import { CC0, lookOf, type Look } from '../157/helpers.ts';
import { decodePng, type Image } from '../3890/helpers.ts';

export {
  type Box, type Image, PACKS, SCENE, arr, boxShows, film2d, flatLook, frameAt, fromHex, hex, isObject, multiply, none, obj,
  packLooks, pixel, readFinal, readJson, runGpu, solid, str, useDeepGpu,
} from '../3890/helpers.ts';
export { filmDoc } from '../157/helpers.ts';
export type { JsonObject };

export const AC = {
  1: 'AC1 #5661.4f352030',
  2: 'AC2 #5661.21fde2cb',
} as const;

export const PLANTED = 'prints_hidden_coverage';

export function inconclusive(reason: string): never {
  expect.fail(`INCONCLUSIVE: ${reason}; this is not a pass`);
}

export function useDirs(): () => string {
  const made: string[] = [];
  afterAll(() => { for (const d of made.splice(0)) rmSync(d, { recursive: true, force: true }); });
  return () => { const d = mkdtempSync(join(tmpdir(), 'deep-5661-')); made.push(d); return d; };
}

export function separatedLook(id: string, colours: Parameters<typeof lookOf>[1], separations: JsonObject[]): Look {
  const def = { ...(JSON.parse(lookOf(id, colours).bytes.toString('utf8')) as JsonObject), separations };
  const bytes = Buffer.from(`${JSON.stringify(def, null, 1)}\n`);
  return { id, sha: createHash('sha256').update(bytes).digest('hex'), bytes };
}

export function namingLook(evidence: string, doc: JsonObject, id: string, def: JsonValue): JsonObject {
  const sha256 = putEvidence(evidence, Buffer.from(`${JSON.stringify(def, null, 1)}\n`));
  const assets = { ...((doc['assets'] as JsonObject | undefined) ?? {}), [id]: { sha256, license: CC0 } };
  return { ...doc, look: { asset: `${id}@1`, theme: 'light' }, assets };
}

const GPU_REFUSALS = /gpu_unavailable|print_unavailable|software_adapter_unavailable|unsupported_platform/;

export function exportedPng(bin: string, evidence: string, document: JsonObject, ask: JsonObject, what: string, planted?: string): Image {
  const out = join(mkdtempSync(join(tmpdir(), 'deep-5661-out-')), 'frames');
  try {
    const call = { call: 'export', doc: DOC.a, out, video: { codec: 'png_seq' }, ...ask };
    const sc = scenario(evidence, [present(DOC.a, document), call], planted ? { planted } : {});
    const [shown, reply] = runShow(bin, sc, planted ? `${what} (planted ${planted})` : what);
    presented(shown!, `${what}: the document`);
    const text = JSON.stringify(reply);
    if (GPU_REFUSALS.test(text)) inconclusive(`${what}: the export found no GPU for the print pass: ${text.slice(0, 600)}`);
    expect(reply!['outcome'], `${what} is exported: ${text.slice(0, 1500)}`).toBe('exported');
    expect(existsSync(out), `${what}: the export wrote ${out}`).toBe(true);
    const frames = statSync(out).isFile() ? [readFileSync(out)] : readdirSync(out).filter((f) => f.endsWith('.png')).sort().map((f) => readFileSync(join(out, f)));
    expect(frames.length, `${what}: the export wrote one PNG frame`).toBe(1);
    return decodePng(frames[0]!);
  } finally {
    rmSync(join(out, '..'), { recursive: true, force: true });
  }
}

export function useShowFull(): () => string {
  const { bin } = useShow([FULL]);
  return () => bin(FULL);
}

export const lumaOf = (r: number, g: number, b: number): number => 0.2126 * r + 0.7152 * g + 0.0722 * b;
