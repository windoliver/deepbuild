import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { expect } from 'vitest';
import { CARGO_ENV, blocked, physicsBin } from '../2009/helpers.ts';
import {
  LAUNCH, REPO, TIMEOUT, ask, bake, cubeScene, hashesOf, none, obj, prebuild, show, twoBalloons,
  type JsonObject, type JsonValue, type World,
} from '../524/helpers.ts';

export { TIMEOUT, prebuild, show, type JsonObject };

const MIB = 1024 * 1024;
export const WASM32 = 'wasm32-unknown-unknown';
export const WASM32_SCRIPT = join(REPO, 'scripts', 'physics-wasm32.mjs');

export interface Case { name: string; world: World; steps: number; extra: JsonObject }

export const BALLOON_STEPS = 600;
export const CUBE_STEPS = 780;

export function balloons(): Case {
  return { name: 'the two balloons (b12, inflate 1.2; b15, inflate 1.5)', world: twoBalloons(), steps: BALLOON_STEPS, extra: {} };
}
export function softCube(): Case {
  return { name: 'the soft cube (jelly, from the built 1 m cube, with the 1 kg ball launched at step 360)', world: cubeScene(), steps: CUBE_STEPS, extra: { track: [LAUNCH] } };
}

function nativeBin(): string {
  try {
    return physicsBin();
  } catch (e) {
    return blocked(`the native deep-physics doesn't build here: ${(e as Error).message.slice(0, 4000)}`);
  }
}

export function native(c: Case): JsonObject {
  return ask([bake(c.world, c.steps, c.extra)], { bin: nativeBin(), where: 'native, on this machine' })[0]!;
}

export function onWasm32(c: Case): JsonObject {
  const what = 'deep-physics on wasm32 (node scripts/physics-wasm32.mjs)';
  if (!existsSync(WASM32_SCRIPT)) blocked(`${what}: scripts/physics-wasm32.mjs isn't in this checkout`);
  const call = bake(c.world, c.steps, c.extra);
  const run = spawnSync(process.execPath, [WASM32_SCRIPT], {
    cwd: REPO, input: `${JSON.stringify(call)}\n`, encoding: 'utf8', maxBuffer: 4096 * MIB, env: { ...process.env, ...CARGO_ENV },
    timeout: TIMEOUT - 300_000, killSignal: 'SIGKILL',
  });
  const code = (run.error as NodeJS.ErrnoException | undefined)?.code;
  if (code === 'ETIMEDOUT') throw Error(`INCONCLUSIVE: ${what} didn't finish within ${(TIMEOUT - 300_000) / 60_000} minutes`);
  if (run.error && code !== 'EPIPE') blocked(`${what} couldn't be run: ${run.error.message}`);
  const stdout = run.stdout ?? '';
  const stderr = run.stderr ?? '';
  if (run.status !== 0 && stderr.includes(`cargo rustc for ${WASM32} failed`)) {
    blocked(`the physics module doesn't build for ${WASM32} on this machine (is the target installed? rustup target add ${WASM32}):\n${stderr.slice(-4000)}`);
  }
  expect(run.status, `${what} exits 0; stdout: ${stdout.slice(0, 1000)}; stderr: ${stderr.slice(-1500)}`).toBe(0);
  const lines = stdout.split('\n').filter((l) => l !== '');
  expect(lines.length, `${what}: one reply to the one bake; stdout: ${stdout.slice(0, 1000)}`).toBe(1);
  let v: JsonValue;
  try { v = JSON.parse(lines[0]!) as JsonValue; } catch { throw Error(`${what}: its reply isn't JSON: ${lines[0]!.slice(0, 600)}`); }
  return obj(v, `${what}: its reply`);
}

export function baked(reply: JsonObject, c: Case, leg: string): string[] {
  expect(reply['ok'], `${c.name} bakes ${leg} (ok: true), not refused: ${show(reply)}`).toBe(true);
  const hashes = hashesOf(reply, `${c.name}, baked ${leg}`);
  expect(hashes.length, `${c.name}, baked ${leg} for ${c.steps} steps, answers ${c.steps + 1} step hashes (the built state and each step's)`).toBe(c.steps + 1);
  expect(new Set(hashes).size, `${c.name}, baked ${leg}: its step hashes change as the world moves`).toBeGreaterThan(1);
  return hashes;
}

export function stepForStep(here: readonly string[], wasm: readonly string[], c: Case): void {
  const f: string[] = [];
  if (wasm.length !== here.length) f.push(`the wasm32 bake has ${wasm.length} step hashes, the native ${here.length}`);
  for (let k = 0; k < Math.max(here.length, wasm.length) && f.length < 10; k++) {
    if (here[k] !== wasm[k]) f.push(`step ${k}: native ${show(here[k])}, wasm32 ${show(wasm[k])}`);
  }
  none(f, `${c.name}: the wasm32 bake's step hashes equal the native bake's on this machine, step for step`);
}
