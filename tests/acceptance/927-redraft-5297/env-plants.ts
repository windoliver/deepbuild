import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, expect } from 'vitest';
import { PHYSICS_BIN, REPO, TIMEOUT, cargoError } from '../2009/helpers.ts';
import { PLANT_ENV, type JsonObject, type Plant } from '../927/helpers.ts';

export const FEATURE = 'env-plants';
export const ENV_PLANTS_TARGET = join(REPO, 'target', 'acceptance-927-redraft-5297');
const BUILD = ['build', '--locked', '-p', 'deep-physics-rapier', '--bin', PHYSICS_BIN, '--features', FEATURE];

let binDir = '';
let built: { bin: string; error: string } | undefined;

function buildWithEnvPlants(): { bin: string; error: string } {
  if (!built) {
    if (!binDir) binDir = mkdtempSync(join(tmpdir(), 'deep-927-redraft-5297-bin-'));
    const bin = join(binDir, PHYSICS_BIN);
    const error = cargoError(BUILD, { CARGO_TARGET_DIR: ENV_PLANTS_TARGET });
    if (error === '') copyFileSync(join(ENV_PLANTS_TARGET, 'debug', PHYSICS_BIN), bin);
    built = { bin, error };
  }
  return built;
}

export function prebuildWithEnvPlants(): void {
  beforeAll(() => { buildWithEnvPlants(); }, TIMEOUT);
  afterAll(() => { if (binDir) rmSync(binDir, { recursive: true, force: true }); binDir = ''; built = undefined; });
}

export function envPlantsBin(): string {
  const { bin, error } = buildWithEnvPlants();
  expect(error, `${PHYSICS_BIN} builds with the ${FEATURE} feature (cargo ${BUILD.join(' ')}, CARGO_TARGET_DIR=target/acceptance-927-redraft-5297)`).toBe('');
  return bin;
}

export function envPlantsOn(calls: JsonObject[], plant?: Plant): JsonObject[] {
  const bin = envPlantsBin();
  const env: NodeJS.ProcessEnv = { ...process.env };
  delete env[PLANT_ENV];
  if (plant) env[PLANT_ENV] = plant;
  const what = `deep-physics built with --features ${FEATURE}${plant ? `, run with ${PLANT_ENV}=${plant}` : `, run without ${PLANT_ENV}`}`;
  const run = spawnSync(bin, [], { cwd: REPO, env, input: `${calls.map((c) => JSON.stringify(c)).join('\n')}\n`, encoding: 'utf8', maxBuffer: 2 ** 31, timeout: TIMEOUT - 300_000, killSignal: 'SIGKILL' });
  expect((run.error as NodeJS.ErrnoException | undefined)?.code === 'ETIMEDOUT' ? 'timed out' : '', `${what} finished in time`).toBe('');
  expect(run.status, `${what} exits 0; stderr: ${(run.stderr ?? '').slice(-1500)}`).toBe(0);
  const lines = (run.stdout ?? '').split('\n').filter((l) => l !== '');
  expect(lines.length, `${what}: one reply per call`).toBe(calls.length);
  return lines.map((l) => JSON.parse(l) as JsonObject);
}
