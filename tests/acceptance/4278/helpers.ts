import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runPlaytest, runSeed } from '../../../packages/checks/playtest/run.ts';
import type { Bot, Play, PlayAnswer, PlayRun, PlaytestInput } from '../../../packages/checks/playtest/types.ts';
import type { CheckResult } from '../../../packages/conformance/src/index.ts';

export { runPlaytest, runSeed };
export type { CheckResult, PlaytestInput };

export const AC = {
  1: '#4278.2901d5c0', 2: '#4278.38032dae', 3: '#4278.28bb96de', 4: '#4278.445bdde8',
  5: '#4278.4763332e', 6: '#4278.0eb85537', 7: '#4278.16c87294',
} as const;

export const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
export const BASE = '5aee255928bfdc3877e68fb932d04ccb0f208dc9';
export const SEED = 4278;
export const STEPS = 6;
export const WON_AT = 3;
export const PIECE = 'piece:band';
export const FLICKS_60 = 705_600_000 / 60;

export const sha256 = (text: string): string => createHash('sha256').update(text).digest('hex');
export const show = (v: unknown, n = 2000): string => (JSON.stringify(v) ?? 'undefined').slice(0, n);

export interface Call { run: PlayRun; index: number | undefined }
export interface Replica { play: Play; calls: Call[] }

function runIndexOf(seed: number, upTo = 1000): Map<number, number> {
  return new Map(Array.from({ length: upTo }, (_, i) => [runSeed(seed, i), i] as const));
}

export function replicaReaching(reaches: (i: number) => boolean, opts: { healthDropsIn?: number } = {}): Replica {
  const index = runIndexOf(SEED);
  const calls: Call[] = [];
  const play: Play = async (_piece, run) => {
    const i = index.get(run.seed);
    calls.push({ run, index: i });
    const steps = typeof run.span === 'object' ? Math.min(run.span.steps, STEPS) : STEPS;
    const won = i !== undefined && reaches(i);
    const tag = `${run.seed}`;
    const values: Record<string, unknown[]> = {
      'band.won': Array.from({ length: steps }, (_, k) => (won && k >= WON_AT ? 1 : 0)),
      'band.health': Array.from({ length: steps }, (_, k) => (i !== undefined && i === opts.healthDropsIn && k >= 2 ? 0 : 5)),
    };
    const answer: PlayAnswer = {
      steps, step: FLICKS_60, track: sha256(`track ${tag}`), entries: [{ control: 'arrow', value: 1, writer: 'bot' }],
      values: Object.fromEntries(run.values.map((p) => [p, values[p] ?? []])), trap: null, bot_trap: null,
      step_times: Array.from({ length: steps }, () => 0.1), fuel: {}, ceilings: {},
      checkpoints: [{ step: 0, hash: sha256(`state ${tag} 0`) }], final: sha256(`final ${tag}`),
      frames: run.frames.map((k) => ({ step: k, sha256: sha256(`frame ${tag} ${k}`) })),
    };
    return answer;
  };
  return { play, calls };
}

export const runsPlayed = (r: Replica): number[] => [...new Set(r.calls.filter((c) => c.index !== undefined && !c.run.track).map((c) => c.index!))].sort((a, b) => a - b);

export const firstN = (n: number): number[] => Array.from({ length: n }, (_, i) => i);

export const losing = (losses: number[]) => { const set = new Set(losses); return (i: number): boolean => !set.has(i); };
export const SIXTEEN_36_72 = losing([4, 9, 14, 19, 44, 54, 64, 74]);

export const BOT: Bot = { policy: { pick: { arrow: { from: [1, 2, 3, 4], every: 0.25 } } } };
export const bandBot = (band: [number, number]): Bot => ({ ...BOT, share: { won: band } });

export function bandInput(bot: Bot, extra: Partial<PlaytestInput> = {}): PlaytestInput {
  return {
    piece: PIECE, bots: [bot], seed: SEED, span: { steps: STEPS },
    play: { values: { won: 'band.won', health: 'band.health' } },
    goals: [{ name: 'won', when: 'won' }],
    ...extra,
  };
}

export const failuresWith = (result: CheckResult, code: string) => result.failures.filter((f) => f.message.includes(code));
export const allText = (result: CheckResult): string => result.failures.map((f) => `${f.test}: ${f.message}`).join('\n');

export const counted = (k: number, n: number): RegExp => new RegExp(`(?<![\\d.])${k} of (?:its )?${n}(?![\\d.])`);
export const interval = (lo: string, hi: string): RegExp => {
  const num = (x: string): string => (x === '0' || x === '1' ? `${x}(?:\\.0+)?` : x.replace('.', '\\.'));
  return new RegExp(`(?<![\\d.])${num(lo)}(?![\\d.])\\D{1,8}(?<![\\d.])${num(hi)}(?![\\d.])`);
};
export const band = (min: string, max: string): RegExp => interval(min, max);

type RunPlaytest = typeof runPlaytest;
let base: Promise<RunPlaytest> | undefined;

export function mergeBaseRunPlaytest(): Promise<RunPlaytest> {
  base ??= (async () => {
    const root = mkdtempSync(join(tmpdir(), 'acceptance-4278-base-'));
    const tar = spawnSync('git', ['-C', REPO, 'archive', '--format=tar', BASE, 'packages/checks/playtest'], { maxBuffer: 1 << 28 });
    if (tar.status !== 0) throw Error(`BLOCKED: git archive of the merge base ${BASE} failed: ${String(tar.stderr)}`);
    const untar = spawnSync('tar', ['-x', '-C', root], { input: tar.stdout });
    if (untar.status !== 0) throw Error(`BLOCKED: unpacking the merge base's playtest failed: ${String(untar.stderr)}`);
    return ((await import(join(root, 'packages/checks/playtest/run.ts'))) as { runPlaytest: RunPlaytest }).runPlaytest;
  })();
  return base;
}
