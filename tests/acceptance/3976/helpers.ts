import { bakeCall, bakedInTheWebPlayer, bakedOf, brief, parallelOf, pieceOf, type Baked, type BlockOrder, type JsonObject } from '../212/helpers.ts';
import type { Program } from '../212/programs.ts';
import { logicAnswers, type Startup, type Verdict } from '../3975/helpers.ts';
import { EDGE, edgeWrites } from './programs.ts';

export const CRITERIA = { 1: '#3976.e10d79c8', 2: '#3976.a108ae79', 3: '#3976.788f04e9', 4: '#3976.3a3fefbe' } as const;
export const titlePrefix = (n: keyof typeof CRITERIA): string => `AC${n} ${CRITERIA[n]}`;

export const ITEM = 'edge';
export const STEPS = 4;
export const THREADS: Record<Verdict, number> = { one_instance: 1, worker_buffers: 4 };
export const RUN_LIMIT_MS = 8 * 60_000;

export const edgePiece = (program: Program): JsonObject => pieceOf({
  [ITEM]: {
    program, writes: edgeWrites, checkpoint: { every: 1 },
    parallel: parallelOf(EDGE.blocks, [['out_at', EDGE.stride]], [['scratch_at', EDGE.scratchBytes]], 500_000),
  },
});

export interface Run { verdict: Verdict; threads?: number; block_order?: BlockOrder; planted?: string }
export const inWords = (run: Run): string => [run.verdict, `${run.threads ?? THREADS[run.verdict]} threads`, run.block_order ? `blocks ${brief(run.block_order)}` : '', run.planted ? `--planted ${run.planted}` : ''].filter(Boolean).join(', ');
export function bakesOf(program: Program, runs: Run[], steps = STEPS): Baked[] {
  const out: Baked[] = [];
  const groups = new Map<string, Run[]>();
  for (const run of runs) groups.set(`${run.verdict}|${run.planted ?? ''}`, [...(groups.get(`${run.verdict}|${run.planted ?? ''}`) ?? []), run]);
  const byRun = new Map<Run, Baked>();
  for (const group of groups.values()) {
    const startup: Startup = { verdict: group[0]!.verdict, ...(group[0]!.planted ? { planted: group[0]!.planted } : {}) };
    const calls = group.map((run) => bakeCall(edgePiece(program), steps, { threads: run.threads ?? THREADS[run.verdict], block_order: run.block_order ?? 'ascending' }, { arrays: [] }));
    logicAnswers(calls, startup, RUN_LIMIT_MS).forEach((reply, i) => byRun.set(group[i]!, bakedOf(reply, `${program.name} (${inWords(group[i]!)})`)));
  }
  for (const run of runs) out.push(byRun.get(run)!);
  return out;
}
export async function webBakesOf(programs: Program[], steps = STEPS): Promise<Baked[]> {
  return bakedInTheWebPlayer(programs.map((program) => ({ piece: edgePiece(program), steps, what: program.name })), RUN_LIMIT_MS);
}

export interface Expected { step: number; block: number; offset: number }
export function trapProblems(baked: Baked, want: Expected): string[] {
  const named = baked.traps.map((t) => ({ item: t.item, kind: t.kind, step: t.step, block: t.block, offset: t.offset }));
  const expected = [{ item: ITEM, kind: 'block_write', step: want.step, block: want.block, offset: want.offset }];
  const out: string[] = [];
  if (JSON.stringify(named) !== JSON.stringify(expected)) out.push(`${baked.what}: the bake's traps are ${brief(named)}, not one block_write naming block ${want.block} and offset ${want.offset} at step ${want.step}`);
  for (let k = 0; k < want.step; k++) {
    const row = baked.rows.get(k)?.[ITEM];
    if (!row || row.failed || row.hash === null) out.push(`${baked.what}, step ${k}: the item didn't step as it should before its stray write, its record is ${brief(row?.raw ?? null)}`);
  }
  return out;
}
export const sameTrapProblems = (runs: Baked[]): string[] => {
  const shown = runs.map((run) => brief(run.traps.map((t) => ({ kind: t.kind, step: t.step, block: t.block, offset: t.offset }))));
  return shown.some((s) => s !== shown[0]) ? [`the traps differ: ${runs.map((run, i) => `${run.what}: ${shown[i]}`).join('; ')}`] : [];
};
