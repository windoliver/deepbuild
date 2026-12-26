import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { REPO, sha256, shown } from '../526/gpu/helpers.ts';
import { rigOf, type Collapse, type Rig } from './skin.ts';

export type Json = { [key: string]: any };
export const ENGINE = join(REPO, 'packages', 'jobs', 'engine');
export type Plant = 'skips-joint-test' | 'log-leaves-one-out' | 'bind-pose-only' | 'new-vertex-buffer' | 'requantizes-weights' | 'flips-triangle';

export const POSED = { bend: 90, samples: 20_000 } as const;
export interface Asked { levels: { ratio: number }[]; error: number; skin: 'aware' | 'ignore' }
export const paramsOf = (a: Asked): Json => ({ ...a, posed: POSED });
export const atRatio = (ratio: number, error: number, skin: Asked['skin'] = 'aware'): Asked => ({ levels: [{ ratio }], error, skin });

export interface Wrote { lods: Buffer; receipt: Json; collapses: Collapse[][] }
export function runTool(mesh: Buffer, asked: Asked, plant?: Plant): Wrote {
  const defaults = { auto: { growth: 2, min_gain: 0.25, max_error: 0.05 }, lock_border: false, keep: [], weld: false };
  const env: NodeJS.ProcessEnv = { PATH: '/usr/bin:/bin', ...(plant ? { DEEP_289_PLANT: plant } : {}) };
  const input = JSON.stringify({ params: { ...defaults, ...paramsOf(asked) }, inputs: { mesh: mesh.toString('base64') } });
  const ran = spawnSync(process.execPath, [join(ENGINE, 'simplify', 'run.mjs')], { cwd: join(ENGINE, 'simplify'), input, env, maxBuffer: 1 << 30, timeout: 1_200_000, killSignal: 'SIGKILL' });
  const what = `the simplify tool${plant ? ` planted with ${plant}` : ''} on ${JSON.stringify(asked)}`;
  if (ran.status !== 0) throw Error(`${what} exited ${ran.status ?? ran.signal}: ${String(ran.stderr).slice(-1500)}`);
  const answer = JSON.parse(String(ran.stdout)) as Json;
  const outputs = (answer['outputs'] ?? {}) as Record<string, string>;
  const missing = ['lods', 'receipt', 'collapses'].filter((n) => typeof outputs[n] !== 'string');
  if (missing.length) throw Error(`${what} wrote no ${missing.join(' and no ')}: ${shown({ outputs: Object.keys(outputs), refused: answer['refused'] ?? null })}`);
  const bytes = (n: string): Buffer => Buffer.from(outputs[n]!, 'base64');
  return { lods: bytes('lods'), receipt: JSON.parse(bytes('receipt').toString('utf8')) as Json, collapses: (JSON.parse(bytes('collapses').toString('utf8')) as { levels: Collapse[][] }).levels };
}

export interface Level { rig: Rig; row: Json; log: Collapse[] }
export function levelOf(w: Wrote, level = 1): Level {
  const row = (w.receipt['levels'] as Json[] | undefined)?.[level - 1];
  const log = w.collapses[level - 1];
  if (!row || !log) throw Error(`the tool's receipt and collapses hold no level ${level}: ${shown(w.receipt as never)}`);
  return { rig: rigOf(w.lods, `lod${level}`), row, log };
}
export const logHash = (log: Collapse[]): string => sha256(JSON.stringify(log));

export function firstRatio<T>(ratios: readonly number[], what: string, made: (ratio: number) => T | undefined): T {
  for (const ratio of ratios) {
    const found = made(ratio);
    if (found !== undefined) return found;
  }
  throw Error(`${what} at none of the ratios ${ratios.join(', ')}`);
}
export const numbersIn = (text: string): Set<number> => new Set([...text.matchAll(/(?<![\w.])\d+(?![\w]|\.\d)/g)].map((m) => Number(m[0])));
