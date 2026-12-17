import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { expect } from 'vitest';

export { frameNamed, naming } from '../195/sprites/helpers.ts';

export const REPO = fileURLToPath(new URL('../../../', import.meta.url));
export const PIXEL_CHECKS = join(REPO, 'packages', 'jobs', 'asset-tools', 'check', 'pixel.mjs');
export const PLANT_ENV = 'DEEP_2426_PLANT';
export const PLANTS = { box: 'ground_reads_box', mean: 'body_reads_mean_column' } as const;
export const AC = {
  1: 'AC1 #2426.a84376e7',
  2: 'AC2 #2426.6e8861d0',
  3: 'AC3 #2426.c8e76cbe',
  4: 'AC4 #2426.adae9d42',
} as const;

export interface FramesOptions { drift?: number; sway?: number; ground?: 'all' | 'none' | number[] }
type FramesHold = (sprite: Buffer, palette: string[], options?: FramesOptions) => string[] | Promise<string[]>;

const message = (e: unknown): string => (e instanceof Error ? e.message : String(e));
export const shown = (failures: string[]): string => failures.join(' | ') || 'no failure';

export async function framesFailures(sprite: Buffer, palette: string[], options: FramesOptions = {}): Promise<string[]> {
  let m: Record<string, unknown> = {};
  try { m = (await import(pathToFileURL(PIXEL_CHECKS).href)) as Record<string, unknown>; } catch (e) { expect.fail(`packages/jobs/asset-tools/check/pixel.mjs can't be loaded: ${message(e)}`); }
  expect(typeof m['framesHold'], 'packages/jobs/asset-tools/check/pixel.mjs exports framesHold').toBe('function');
  return await (m['framesHold'] as FramesHold)(sprite, palette, options);
}

const FRAMES_IN_CHILD = `
const chunks = [];
for await (const c of process.stdin) chunks.push(c);
const a = JSON.parse(Buffer.concat(chunks).toString('utf8'));
const { framesHold } = await import(a.url);
process.stdout.write(JSON.stringify(await framesHold(Buffer.from(a.sprite, 'base64'), a.palette, a.options)));
`;

export function framesFailuresPlanted(plant: string, sprite: Buffer, palette: string[], options: FramesOptions = {}): string[] {
  const env: NodeJS.ProcessEnv = { ...process.env };
  for (const k of Object.keys(env)) if (k.startsWith('GIT_') || /^DEEP_\d+_PLANT$/.test(k)) delete env[k];
  env[PLANT_ENV] = plant;
  const input = JSON.stringify({ url: pathToFileURL(PIXEL_CHECKS).href, sprite: sprite.toString('base64'), palette, options });
  const r = spawnSync(process.execPath, ['--input-type=module', '-e', FRAMES_IN_CHILD], { cwd: REPO, input, encoding: 'utf8', maxBuffer: 1 << 26, env, timeout: 300_000, killSignal: 'SIGKILL' });
  expect(r.status, `sprite.frames planted ${plant} runs: ${(r.stderr ?? '').slice(-1500)}`).toBe(0);
  return JSON.parse(r.stdout) as string[];
}
