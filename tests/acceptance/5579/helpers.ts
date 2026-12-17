import { spawn } from 'node:child_process';
import { availableParallelism } from 'node:os';
import { join } from 'node:path';
import { expect } from 'vitest';
import { ASSET_TOOLS, SPRITE_KIND, SPRITE_TOOL, TRIPLE, assetTools, sha256, show, type Json } from '../195/sprites/helpers.ts';

export { sha256, show };

export const AC = { 1: 'AC1 #5579.ab41d02a', 2: 'AC2 #5579.c8b9eb85' } as const;
export const PLANT_ENV = 'DEEP_5579_PLANT';
export const MERGE_BASE_GLINT = 'glint_merge_base';
export const SEEDS = Array.from({ length: 50 }, (_, i) => i + 1);
export const CELLS = [32, 48, 64];
export const FRAMES = [4, 8, 16, 32];
export const PALETTE = 'dawn16';
export const SEED_259 = { kind: 'item', cell: 64, palette: PALETTE, frames: 16, seed: 259 };
export const SEED_195_SHA = 'b4d85134b1aa49d5b6ec8e5acf918d8be6bd79321984f32e234c5021b5e9790d';
export const SWEEP_TIMEOUT = 900_000;

export interface Ran { outputs: Record<string, string>; refused: string | null; broke: string | null }

export interface Procedural { dir: string; entry: string; kind: Json; checks: Record<string, (spec: unknown) => Promise<unknown>> }
export async function procedural(): Promise<Procedural> {
  const a = await assetTools();
  const kind = a.jobs[SPRITE_KIND];
  expect(kind ? '' : `the asset-tools plug-in registers no job kind ${SPRITE_KIND}`).toBe('');
  const run = a.tools.find((t) => t.kind === SPRITE_KIND && t.d['tool'] === SPRITE_TOOL)?.d['run'] as Json | undefined;
  expect(typeof run?.['dir'] === 'string' && typeof run['entry'] === 'string', `${SPRITE_TOOL} runs as its own files (run {dir, entry}): ${show(run)}`).toBe(true);
  return { dir: String(run!['dir']), entry: String(run!['entry']), kind: kind!, checks: a.checks };
}

export function runJob(t: Procedural, params: Json, plant?: string): Promise<Ran> {
  const env: NodeJS.ProcessEnv = { ...process.env, DEEP_TARGET_TRIPLE: TRIPLE };
  for (const k of Object.keys(env)) if (k.startsWith('GIT_') || /^DEEP_\d+_PLANT$/.test(k)) delete env[k];
  if (plant) env[PLANT_ENV] = plant;
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [join(ASSET_TOOLS, t.dir, t.entry)], { cwd: join(ASSET_TOOLS, t.dir), env, timeout: 300_000, killSignal: 'SIGKILL' });
    const out: Buffer[] = [];
    const err: Buffer[] = [];
    child.stdout.on('data', (b: Buffer) => out.push(b));
    child.stderr.on('data', (b: Buffer) => err.push(b));
    child.on('error', (e) => resolve({ outputs: {}, refused: null, broke: e.message }));
    child.on('close', (code) => {
      if (code !== 0) return resolve({ outputs: {}, refused: null, broke: `exits ${code}: ${Buffer.concat(err).toString('utf8').slice(-600)}` });
      try {
        const answer = JSON.parse(Buffer.concat(out).toString('utf8').trim().split('\n').pop() || '{}') as Json;
        resolve(typeof answer['refused'] === 'string' ? { outputs: {}, refused: answer['refused'], broke: null } : { outputs: (answer['outputs'] ?? {}) as Record<string, string>, refused: null, broke: null });
      } catch (e) {
        resolve({ outputs: {}, refused: null, broke: `answers no JSON: ${e instanceof Error ? e.message : String(e)}` });
      }
    });
    child.stdin.end(JSON.stringify({ params, inputs: {} }));
  });
}

export async function checkFailures(t: Procedural, name: string, params: Json, outputs: Record<string, string>): Promise<string[]> {
  const check = t.checks[name];
  if (!check) return [`the asset-tools plug-in registers no check ${name}`];
  const v = (await check({ job: { params, inputs: {} }, outputs })) as Json;
  const failures = (v?.['failures'] ?? []) as Json[];
  if (v?.['outcome'] === 'passed' && !failures.length) return [];
  return failures.length ? failures.map((f) => String(f['message'])) : [`${name} gives ${show(v, 300)}`];
}

export const named = (params: Json): string => `seed ${params['seed']}, ${params['cell']} px, ${params['frames']} frames`;

export async function sweep(t: Procedural, plant?: string): Promise<{ failures: string[]; kept: number }> {
  const all = SEEDS.flatMap((seed) => CELLS.flatMap((cell) => FRAMES.map((frames) => ({ kind: 'item', cell, palette: PALETTE, frames, seed }))));
  const failures: { at: number; text: string }[] = [];
  let kept = 0;
  let next = 0;
  const worker = async (): Promise<void> => {
    while (next < all.length) {
      const at = next++;
      const params = all[at]!;
      const ran = await runJob(t, params, plant);
      if (ran.broke) failures.push({ at, text: `${named(params)}: the job ${ran.broke}` });
      if (ran.broke || ran.refused !== null) continue;
      kept++;
      for (const f of await checkFailures(t, 'sprite.frames', params, ran.outputs)) failures.push({ at, text: `${named(params)}: ${f}` });
    }
  };
  await Promise.all(Array.from({ length: Math.max(1, Math.min(8, availableParallelism() - 1)) }, worker));
  return { failures: failures.sort((a, b) => a.at - b.at).map((f) => f.text), kept };
}
