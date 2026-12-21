import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect } from 'vitest';
import { ffmpeg } from '../499/video/helpers.ts';
import { DOC, isObject, present, putEvidence, scenario } from '../501/helpers.ts';
import { SIZE, runShow } from '../3967/helpers.ts';
import { FRAMES, SKY, skyScene, type JsonObject, type JsonValue } from '../5255/helpers.ts';

export { AC, FRAMES, SKY, TIMEOUT, baseShow, blocked, none, sdrHalvesVideo, useBinary, useTemp } from '../5255/helpers.ts';

export const GLOWS = 16;
const brief = (v: JsonValue | undefined, n = 1200): string => (JSON.stringify(v ?? null) ?? 'undefined').slice(0, n);
const asArr = (v: JsonValue | undefined): JsonValue[] => (Array.isArray(v) ? v : []);

export function glowRowScene(sha: string): JsonObject {
  const doc = skyScene(sha);
  const items = { ...(doc['items'] as Record<string, JsonObject>) };
  for (let k = 0; k < GLOWS; k++) {
    items[`m${k}`] = { id: `m${k}`, kind: 'material@1', name: `Glow ${k}`, order: `b${k}`, layer: 'main', params: { base_color: [0, 0, 0, 1], emission: [1, 1, 1], emission_strength: (k + 1) / 10 } };
    const [col, row] = [k % 8, Math.floor(k / 8)];
    items[`g${k}`] = { id: `g${k}`, kind: 'mark.box@1', name: `Box ${k}`, order: `c${k}`, layer: 'main', material: `m${k}`, params: { size: [0.5, 0.5, 0.1], paint: { fill: { role: 'glow' } } }, at: { pos: [(col - 3.5) * 0.6, -0.4 - 0.6 * row, -5] } };
  }
  return { ...doc, id: 'sky-glow-row-5255', title: 'Sky and glow row 5255', description: 'A camera under a video sky, sixteen glowing boxes in two rows below the horizon.', items };
}

export interface SdrDrawing { hashes: JsonValue; frames: string[]; sides: string }

function skySides(path: string): string {
  const [w, h] = SIZE;
  const raw = ffmpeg(['-i', path, '-map', '0:v:0', '-f', 'rawvideo', '-pix_fmt', 'gray', '-']);
  const at = (k: number, x0: number): number => {
    let sum = 0;
    for (let y = h / 8; y < (h * 3) / 8; y++) for (let x = x0; x < x0 + w / 8; x++) sum += raw[k * w * h + y * w + x]!;
    return sum / ((h / 4) * (w / 8));
  };
  return [0, FRAMES - 1].map((k) => `frame ${k}: left ${at(k, w / 4).toFixed(1)}, right ${at(k, (w * 5) / 8).toFixed(1)}`).join('; ');
}

export function sdrDrawing(bin: string, dir: string, video: string, tag: string): SdrDrawing {
  const evidence = join(dir, `evidence-${tag}`);
  const sha = putEvidence(evidence, readFileSync(video));
  const out = join(dir, `${tag}.mp4`);
  const call: JsonObject = { call: 'export', doc: DOC.a, out, frame_rate: [30, 1], range: [0, (FRAMES * 705_600_000) / 30], size: SIZE, video: { codec: 'hevc', color: 'bt709' } };
  const [shown, reply] = runShow(bin, scenario(evidence, [present(DOC.a, glowRowScene(sha)), call]), `the sky \`${SKY}\` scene's ${tag} bt709 export`);
  expect(shown!['outcome'], `the sky scene is presented: ${brief(shown)}`).toBe('presented');
  expect(reply!['outcome'], `the sky \`${SKY}\`'s ${tag} bt709 export is delivered: ${brief(reply)}`).toBe('exported');
  const frames = ffmpeg(['-i', out, '-map', '0:v:0', '-f', 'framemd5', '-']).toString('utf8').split('\n').filter((l) => /^0,/.test(l)).map((l) => l.split(',').pop()!.trim());
  const receipt = reply!['receipt'];
  return { hashes: isObject(receipt) ? (receipt['frame_hashes'] ?? null) : null, frames, sides: skySides(out) };
}

export function sdrDifferences(now: SdrDrawing, base: SdrDrawing): string[] {
  const out: string[] = [];
  if (asArr(now.hashes).length !== FRAMES || brief(now.hashes, 1e6) !== brief(base.hashes, 1e6)) out.push(`the receipt's frame_hashes are ${brief(now.hashes, 600)} here and ${brief(base.hashes, 600)} on the merge base`);
  if (now.frames.length !== FRAMES || base.frames.length !== FRAMES) out.push(`ffmpeg decodes ${now.frames.length} frames here and ${base.frames.length} on the merge base, not ${FRAMES}`);
  now.frames.forEach((m, k) => { if (m !== base.frames[k]) out.push(`ffmpeg's decoded frame ${k} has MD5 ${m} here and ${base.frames[k] ?? 'none'} on the merge base`); });
  return out;
}
