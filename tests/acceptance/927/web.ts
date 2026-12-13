import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect } from 'vitest';
import { REPO, TARGET, TIMEOUT } from '../2009/helpers.ts';
import { inChrome } from '../532/helpers.ts';
import type { JsonObject } from './helpers.ts';

const WASM = join(TARGET, 'wasm32-unknown-unknown', 'debug', 'deep_physics_rapier.wasm');
export const LINUX_EXPORT = 'DEEP_927_X64_LINUX_EXPORT';
const inconclusive = (why: string): never => { throw Error(`INCONCLUSIVE (cross-machine): ${why}; this is not a pass`); };

function wasmBytes(): Buffer {
  const run = spawnSync(process.execPath, [join(REPO, 'scripts', 'physics-wasm32.mjs')], { cwd: REPO, input: '', encoding: 'utf8', maxBuffer: 1 << 28, timeout: TIMEOUT - 600_000, killSignal: 'SIGKILL' });
  expect(run.status, `node scripts/physics-wasm32.mjs builds the wasm32 physics module: ${(run.stderr ?? '').slice(-2000)}`).toBe(0);
  return readFileSync(WASM);
}

const runner = (wasm: Buffer): string => `const raw = atob(${JSON.stringify(wasm.toString('base64'))});
const bytes = new Uint8Array(raw.length);
for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
const { instance } = await WebAssembly.instantiate(bytes, {});
const { memory, deep_physics_alloc: alloc, deep_physics_call: call, deep_physics_free: free } = instance.exports;
export async function bake(request) {
  const line = new TextEncoder().encode(JSON.stringify(request));
  const at = alloc(line.length);
  new Uint8Array(memory.buffer, at, line.length).set(line);
  const room = call(at, line.length);
  const ptr = Number(room >> 32n), len = Number(room & 0xffffffffn);
  const text = new TextDecoder().decode(new Uint8Array(memory.buffer, ptr, len).slice());
  free(ptr, len);
  return JSON.parse(text);
}
`;

export async function inBrowser(calls: JsonObject[]): Promise<{ userAgent: string; replies: JsonObject[] }> {
  const { userAgent, replies } = await inChrome(runner(wasmBytes()), calls, TIMEOUT - 900_000);
  return { userAgent, replies: replies as JsonObject[] };
}

export function writeLinuxJob(name: string, call: JsonObject): void {
  const dir = join(tmpdir(), 'deep-927-proof');
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, `${name}.call.json`), `${JSON.stringify(call)}\n`);
}

export function linuxReply(file: string): JsonObject {
  const dir = process.env[LINUX_EXPORT];
  if (!dir) inconclusive(`${LINUX_EXPORT} names no folder from #520's Linux x86_64 golden run on #1090`);
  const path = join(dir!, file);
  if (!existsSync(path)) inconclusive(`#520's Linux x86_64 run at ${dir} holds no ${file}`);
  return JSON.parse(readFileSync(path, 'utf8')) as JsonObject;
}
