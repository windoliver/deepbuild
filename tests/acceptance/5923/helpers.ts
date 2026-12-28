import { expect } from 'vitest';
import { keepAsset, sha256, tempDir, type Pool } from '../184/helpers.ts';
import { MAZE_DOC, TRAIN_KIND, openHub, playtestSpec, show, type CheckResult, type Hub, type Obj } from '../4285/helpers.ts';
import { EXIT_GOAL, PUSH_PLAY, REWARD, RUNS, SEED, SPAN, yardAssets, yardDocument } from './yard.ts';

export { canon, macOnly, openPool, runSeed, show, shown, type CheckResult, type Hub, type Obj } from '../4285/helpers.ts';

export const AC = { 1: '#5923.32e0f66b', 2: '#5923.df49f776' } as const;
export const TIMEOUT = 5_400_000;
export const PLANT_ENV = 'DEEP_5923_PLANT';
export const LOGIC_ONLY = 'copy-steps-logic-only';
export const YARD_DOC = MAZE_DOC;
export const YARD_AT = `${YARD_DOC}@1`;
const DEADLINE = 3_600_000;

delete process.env[PLANT_ENV];

export const yardReplica = (pool: () => Pool) => async (c: Obj): Promise<Obj> => {
  const { call: _call, piece, ...run } = c;
  if (piece !== YARD_AT) return { ok: false, error: { code: 'refused', message: `no document ${String(piece)} in this suite's hub` } };
  return pool().play({ ...run, document: yardDocument() }, YARD_AT);
};

export const openYardHub = (pool: () => Pool, packages: ('train' | 'playtest')[]): Promise<Hub> => openHub(packages, yardReplica(pool));

export interface Trained { sha: string; report: Obj }
export async function trainYard(hub: Hub, steps: number, plant?: string): Promise<Trained> {
  const listed = (hub.host['jobs']() as Obj[]).find((k) => k['kind'] === TRAIN_KIND);
  const tool = listed?.['tools']?.[0]?.['tool'] as string | undefined;
  expect(tool, `the hub lists a tool of the job kind ${TRAIN_KIND}`).toBeTypeOf('string');
  const params = hub.host['jobParams'](TRAIN_KIND, { play: PUSH_PLAY, reward: REWARD, steps, seed: SEED });
  const piece = Buffer.from(JSON.stringify({ document: yardDocument(), assets: yardAssets() }));
  if (plant) process.env[PLANT_ENV] = plant;
  let outputs: Record<string, Uint8Array>;
  try {
    outputs = await hub.host['runJobTool'](tool, TRAIN_KIND, params, { piece }, undefined, undefined, () => undefined);
  } finally {
    delete process.env[PLANT_ENV];
  }
  expect(outputs['policy'] && outputs['report'], `the train job writes the outputs policy and report: ${show(Object.keys(outputs))}`).toBeTruthy();
  const bytes = Buffer.from(outputs['policy']!);
  const sha = sha256(bytes);
  keepAsset({ sha, b64: bytes.toString('base64') });
  return { sha, report: JSON.parse(Buffer.from(outputs['report']!).toString('utf8')) as Obj };
}

export const yardPlaytest = (bots: Obj[]): Obj => ({
  piece: YARD_AT, play: PUSH_PLAY, bots, runs: RUNS, seed: SEED, span: SPAN, goals: [EXIT_GOAL], piece_seed: 'own', frames: { every: 0 },
});
export async function runYardPlaytest(hub: Hub, input: Obj): Promise<CheckResult & { runs?: Obj[] }> {
  return (await hub.host['runCheck']('playtest', playtestSpec('playtest', input), { checkout: tempDir('checkout5923'), deadline: DEADLINE })) as CheckResult & { runs?: Obj[] };
}
export const reachedBy = (runs: Obj[], b: number): number =>
  runs.filter((r) => String(r['test']).startsWith(`bot ${b} run `) && r['goals']?.['exit'] !== undefined).length;

export interface Checkpoint { step: number; hash: string }
export interface Episode { number: number; seed: number; steps: number; entries: Obj[]; checkpoints: Checkpoint[] }
const checkpointsOf = (v: unknown, what: string): Checkpoint[] => {
  expect(Array.isArray(v) && v.length > 0, `${what} is a non-empty list of checkpoints: ${show(v)}`).toBe(true);
  return (v as Obj[]).map((c, i) => {
    expect(Number.isInteger(c['step']) && typeof c['hash'] === 'string' && c['hash'].length > 0, `${what}[${i}] is {step, hash}: ${show(c)}`).toBe(true);
    return { step: c['step'] as number, hash: c['hash'] as string };
  });
};
export function episodeOf(report: Obj): Episode {
  const e = report['episode'] as Obj | undefined;
  expect(e !== null && typeof e === 'object', `the train job's report holds its episode 0 as a copy stepped it: ${show(report)}`).toBe(true);
  expect(e!['number'], 'the report\'s episode is the job\'s episode 0').toBe(0);
  expect(Number.isSafeInteger(e!['seed']) && Number.isInteger(e!['steps']) && e!['steps'] > 0, `the episode names its seed and its steps: ${show(e)}`).toBe(true);
  expect(Array.isArray(e!['entries']), `the episode holds its track's entries: ${show(e)}`).toBe(true);
  return { number: 0, seed: e!['seed'], steps: e!['steps'], entries: e!['entries'] as Obj[], checkpoints: checkpointsOf(e!['checkpoints'], 'the episode\'s checkpoints') };
}

export async function replicaCheckpoints(pool: Pool, e: Episode): Promise<Checkpoint[]> {
  const reply = await pool.play({ document: yardDocument(), seed: e.seed, piece_seed: 'own', track: e.entries, span: { steps: e.steps }, play: PUSH_PLAY, frames: [] }, YARD_AT);
  expect(reply['ok'], `the replica plays the episode's track from its seed: ${show(reply)}`).toBe(true);
  return checkpointsOf(reply['checkpoints'], 'the replica\'s checkpoints');
}

export interface Difference { step: number; copy: string | null; replica: string | null }
export function firstDifference(copy: Checkpoint[], replica: Checkpoint[]): Difference | null {
  const a = new Map(copy.map((c) => [c.step, c.hash]));
  const b = new Map(replica.map((c) => [c.step, c.hash]));
  const steps = [...new Set([...a.keys(), ...b.keys()])].sort((x, y) => x - y);
  for (const step of steps) if (a.get(step) !== b.get(step)) return { step, copy: a.get(step) ?? null, replica: b.get(step) ?? null };
  return null;
}
export const differenceText = (d: Difference): string =>
  `the copy's checkpoints first differ from the replica's at step ${d.step}: copy ${d.copy ?? 'none'}, replica ${d.replica ?? 'none'}`;
