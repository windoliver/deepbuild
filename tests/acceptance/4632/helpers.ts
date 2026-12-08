import { mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect } from 'vitest';
import { answered, arr, countsCall, num, obj, run, writeDoc, type JsonObject, type Planted } from '../1903/helpers.ts';

export { REPO, sceneDoc, separateItemsDoc, useBuild, useOut } from '../1903/helpers.ts';

export type Planted4632 = 'texture_per_frame' | 'sampler_per_frame' | 'view_per_frame';

export interface Made {
  frame: number; textures: number; samplers: number; texture_views: number; waits: number; ui_waits: number;
}

const KEYS = ['textures', 'samplers', 'texture_views', 'waits', 'ui_waits'] as const;

export function framesOf(reply: JsonObject, what: string): Made[] {
  answered(reply, what);
  return arr(reply['frames'], `${what}: frames`).map((f, i) => {
    const at = `${what}: frames[${i}]`;
    const o = obj(f, at);
    const row: Made = { frame: num(o['frame'], `${at}.frame`), textures: 0, samplers: 0, texture_views: 0, waits: 0, ui_waits: 0 };
    for (const key of KEYS) row[key] = num(o[key], `${at}.${key}`);
    return row;
  });
}

export function countFrames(bin: string, dir: string, name: string, doc: JsonObject, seconds: number, planted?: Planted4632): Made[] {
  const path = writeDoc(dir, name, doc);
  const [reply] = run(bin, dir, [countsCall(path, seconds)], planted ? { planted: planted as unknown as Planted } : {});
  return framesOf(reply!, `${name} over ${seconds} s${planted ? `, planted ${planted}` : ''}`);
}

export function madeAfterFirstProblems(frames: Made[]): string[] {
  const out: string[] = [];
  for (const key of ['textures', 'samplers'] as const) {
    const f = frames.slice(1).find((x) => x[key] !== 0);
    if (f) out.push(`frame ${f.frame}${f.frame === 1 ? ', the second frame,' : ''} makes ${f[key]} ${key}; every frame after the first makes 0`);
  }
  return out;
}

export function expectFramesInOrder(frames: Made[], n: number, what: string): void {
  expect(frames.length, `${what}: a row for each of its ${n} frames`).toBe(n);
  expect(frames.map((f) => f.frame), `${what}: frames 0 … ${n - 1} in order`).toEqual(Array.from({ length: n }, (_, i) => i));
}

export function keepProof(name: string, frames: Made[]): string {
  const dir = join(tmpdir(), 'deep-4632-proof');
  mkdirSync(dir, { recursive: true });
  const path = join(dir, `${name}.json`);
  writeFileSync(path, `${JSON.stringify({ frames })}\n`);
  return path;
}
