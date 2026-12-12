import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { expect } from 'vitest';
import { outputsOf } from '../2388/helpers.ts';
import { readGlb, type Glb } from '../517/scene/gltf.ts';
import { TIMEOUT, importScene, kept, must, openWorld, sceneDone, show, stored, type Imported, type Line, type Plant, type World } from '../517/scene/helpers.ts';

export * from './geometry.ts';

for (const key of Object.keys(process.env)) if (/^GIT_/.test(key)) delete process.env[key];

export { TIMEOUT, must, openWorld, show, type Glb, type Line, type World };
export const AC = { 1: 'AC1 #517.4d63eb8b', 7: 'AC7 #517.7b2dab30' } as const;

export interface Pin { repo: string; commit: string; path: string; sha256: string; size: number }
const CACHE = join(homedir(), '.cache', 'deepbuild-acceptance', 'upstream');
const sha256 = (b: Buffer): string => createHash('sha256').update(b).digest('hex');
function blocked(reason: string, unblock: string): never {
  expect.fail(`BLOCKED: ${reason}; to unblock: ${unblock}`);
}
export async function upstreamFile(pin: Pin): Promise<Buffer> {
  const at = join(CACHE, pin.sha256);
  if (existsSync(at)) {
    const cached = readFileSync(at);
    if (sha256(cached) === pin.sha256 && cached.length === pin.size) return cached;
  }
  const url = `https://raw.githubusercontent.com/${pin.repo}/${pin.commit}/${pin.path}`;
  const place = `place the file whose SHA-256 is ${pin.sha256} (${pin.size} bytes) at ~/.cache/deepbuild-acceptance/upstream/${pin.sha256}`;
  let got: Buffer;
  try {
    const response = await fetch(url);
    if (!response.ok) return blocked(`${url} answered HTTP ${response.status}`, `run once with the network, or ${place}`);
    got = Buffer.from(await response.arrayBuffer());
  } catch (e) {
    return blocked(`${url} couldn't be fetched: ${e instanceof Error ? e.message : String(e)}`, `run once with the network, or ${place}`);
  }
  if (sha256(got) !== pin.sha256 || got.length !== pin.size) return blocked(`${url} gives ${got.length} bytes hashing to ${sha256(got)}, not the pinned ${pin.sha256}`, place);
  mkdirSync(CACHE, { recursive: true });
  writeFileSync(`${at}.${process.pid}`, got);
  renameSync(`${at}.${process.pid}`, at);
  return got;
}

export function placed(w: World, name: string, bytes: Buffer | string): string {
  writeFileSync(join(w.files, name), bytes);
  return name;
}
export const importedStage = (w: World, name: string, bytes: Buffer | string): Promise<Imported> => sceneDone(w, placed(w, name, bytes));

const planted = new Map<Plant, Promise<World | string>>();
export function plantedWorld(plant: Plant): Promise<World | string> {
  if (!planted.has(plant)) planted.set(plant, openWorld(plant));
  return planted.get(plant)!;
}
export async function plantRejected(plant: Plant, name: string, bytes: Buffer | string, subject: RegExp, upstreamFailures: (g: Glb) => string[]): Promise<string[]> {
  const w = must(await plantedWorld(plant), `a hub planted ${plant}`);
  const before = kept(w);
  const o = await importScene(w, placed(w, name, bytes));
  console.log(`planted ${plant}, ${name}: ${o.text.slice(0, 900)}`);
  const status = o.value['status'];
  if (status === 'failed') {
    const problems: string[] = [];
    const reason = typeof o.value['reason'] === 'string' ? o.value['reason'] : show(o.value['reason']);
    if (o.value['check'] !== 'import.scene') problems.push(`the planted ${plant} import of ${name} failed ${show(o.value['check'])}, not the output check import.scene`);
    if (!subject.test(reason)) problems.push(`the planted ${plant} import of ${name} failed with a reason that doesn't name ${String(subject)}: ${reason.slice(0, 900)}`);
    if (Object.keys(outputsOf(o)).length) problems.push(`the failed planted import of ${name} still answered outputs ${show(o.value['outputs'])}`);
    if (show(kept(w), 100_000) !== show(before, 100_000)) problems.push(`the failed planted import of ${name} kept files in the evidence store`);
    return problems;
  }
  if (status === 'done') {
    const bytesOut = stored(w, outputsOf(o)['mesh'] ?? '');
    if (!bytesOut) return [`the planted ${plant} import of ${name} is done but the evidence store holds no mesh output`];
    const g = readGlb(bytesOut);
    if (typeof g === 'string') return [`the planted ${plant} import of ${name} is done but its mesh output can't be read: ${g}`];
    return upstreamFailures(g).length ? [] : [`the planted ${plant} import of ${name} is done and its .glb passes the upstream assertion`];
  }
  return [`the planted ${plant} import of ${name} is neither failed nor done: ${o.text.slice(0, 900)}`];
}
