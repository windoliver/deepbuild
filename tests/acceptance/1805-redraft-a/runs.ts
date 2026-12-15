import { expect } from 'vitest';
import { arr, bakeOf, int, obj, show, str, type Bake, type JsonObject, type JsonValue } from '../190/helpers.ts';
import { behave, linkOf, moduleOf, offsets, piece, type Use } from '../1805/helpers.ts';
import { AGENTS, stampWrites, stampedTreeProgram } from './stamped.ts';
import { wideTree } from './shapes.ts';

export const ID = 'herd';
export const STEPS = 3600;
export const RATE = 60;
export const EVERY = 300;
export const RING_BYTES = 256 * 1024 * 1024;
export const CHECKPOINT_STEPS = Array.from({ length: STEPS / EVERY + 1 }, (_, i) => i * EVERY);
export const RESTORE_FROM = CHECKPOINT_STEPS.filter((c) => c < STEPS);

export function herdPiece(use: Use): JsonObject {
  const tree = wideTree();
  expect(tree.nodes.length, 'the tree has 40 nodes').toBe(40);
  const writes = stampWrites();
  const program = stampedTreeProgram(moduleOf(use), tree.bytes.length, RATE, offsets(writes));
  return piece({
    [ID]: { program, writes, links: [linkOf(use)], assets: [tree.bytes], stepRate: RATE, extra: { checkpoint: { every: EVERY, budget: RING_BYTES } } },
  }, behave().assets);
}

const restores = (): JsonValue => RESTORE_FROM.map((from) => ({ from, steps: STEPS - from }));
export const herdBake = (p: JsonObject, arrays: string[]): JsonObject => ({ call: 'bake', piece: p, track: [], steps: STEPS, restores: restores(), arrays });
export const herdPlan = (p: JsonObject): JsonObject => ({ call: 'web_plan', piece: p, track: [], steps: STEPS, restores: restores() });
export const straightBake = (p: JsonObject): JsonObject => ({ call: 'bake', piece: p, track: [], steps: STEPS, arrays: [`${ID}.stamp`, `${ID}.ticked`, `${ID}.ret`] });

export interface Hashes { steps: string[]; checkpoints: string[] }
export interface HerdRun { straight: Hashes; restored: Record<number, Hashes>; bake: Bake }

const stepLines = (steps: JsonValue, what: string): string[] => arr(steps, what).map((s, i) => {
  const o = obj(s, `${what}[${i}]`);
  const h = obj(obj(o['items'], `${what}[${i}].items`)[ID], `${what}[${i}].items.${ID}`)['hash'];
  return `${int(o['step'], `${what}[${i}].step`)} ${String(h)}`;
});
const checkpointLines = (v: JsonValue | undefined, what: string): string[] =>
  arr(obj(v ?? {}, what)[ID] ?? [], `${what}.${ID}`).map((c, i) => {
    const o = obj(c, `${what}.${ID}[${i}]`);
    return `${int(o['step'], `${what}.${ID}[${i}].step`)} ${str(o['deep_hash'], `${what}.${ID}[${i}].deep_hash`)}`;
  });

export function herdRunOf(reply: JsonObject | undefined, what: string, web: boolean): HerdRun {
  const bake = bakeOf(reply!, what, web);
  expect(bake.traps, `${what}: no trap: ${show(bake.traps as unknown as JsonValue)}`).toEqual([]);
  const straight = { steps: stepLines(reply!['steps']!, `${what}.steps`), checkpoints: checkpointLines(reply!['checkpoints'], `${what}.checkpoints`) };
  const restored: Record<number, Hashes> = {};
  for (const [i, r] of arr(reply!['restores'] ?? [], `${what}.restores`).entries()) {
    const o = obj(r, `${what}.restores[${i}]`);
    restored[int(o['from'], `${what}.restores[${i}].from`)] = { steps: stepLines(o['steps']!, `${what}.restores[${i}].steps`), checkpoints: checkpointLines(o['checkpoints'], `${what}.restores[${i}].checkpoints`) };
  }
  return { straight, restored, bake };
}

const stepOf = (line: string | undefined): number => Number((line ?? '').split(' ')[0]);
export function firstStepThatDiffers(a: readonly string[], b: readonly string[]): number | null {
  for (let i = 0; i < Math.max(a.length, b.length); i++) if (a[i] !== b[i]) return Math.min(stepOf(a[i] ?? b[i]), stepOf(b[i] ?? a[i]));
  return null;
}

export function restoreMisses(run: HerdRun): string[] {
  const out: string[] = [];
  const steps = run.straight.steps.map(stepOf);
  const marks = run.straight.checkpoints.map(stepOf);
  if (JSON.stringify(marks) !== JSON.stringify(CHECKPOINT_STEPS)) out.push(`the straight run's checkpoints are at ${JSON.stringify(marks)}, not every ${EVERY} steps from 0 to ${STEPS}`);
  if (steps.length !== STEPS || steps[0] !== 0 || steps[STEPS - 1] !== STEPS - 1) out.push(`the straight run recorded ${steps.length} steps, not 0 to ${STEPS - 1}`);
  for (const c of RESTORE_FROM) {
    const r = run.restored[c];
    if (!r) { out.push(`no restore from checkpoint ${c}`); continue; }
    const wantCheckpoints = run.straight.checkpoints.filter((l) => stepOf(l) >= c);
    const wantSteps = run.straight.steps.filter((l) => stepOf(l) >= c);
    const cp = firstStepThatDiffers(wantCheckpoints, r.checkpoints);
    if (cp !== null) out.push(`restored from ${c}: the full-state hash first differs at checkpoint ${cp}`);
    const st = firstStepThatDiffers(wantSteps, r.steps);
    if (st !== null) out.push(`restored from ${c}: the step hash first differs at step ${st}`);
  }
  return out;
}

export function hostMisses(mine: HerdRun, theirs: HerdRun, host: string): string[] {
  const out: string[] = [];
  const cp = firstStepThatDiffers(mine.straight.checkpoints, theirs.straight.checkpoints);
  if (cp !== null) out.push(`${host}: the straight run's full-state hash first differs at checkpoint ${cp}`);
  const st = firstStepThatDiffers(mine.straight.steps, theirs.straight.steps);
  if (st !== null) out.push(`${host}: the straight run's step hash first differs at step ${st}`);
  for (const c of RESTORE_FROM) {
    const a = mine.restored[c], b = theirs.restored[c];
    if (!a || !b) { out.push(`${host}: restore from ${c} is missing`); continue; }
    const rc = firstStepThatDiffers(a.checkpoints, b.checkpoints);
    if (rc !== null) out.push(`${host}: restored from ${c}, the full-state hash first differs at checkpoint ${rc}`);
    const rs = firstStepThatDiffers(a.steps, b.steps);
    if (rs !== null) out.push(`${host}: restored from ${c}, the step hash first differs at step ${rs}`);
  }
  return out;
}

export function stampsOf(b: Bake): number[][] {
  return b.steps.map((s) => {
    const v = s.arrays[`${ID}.stamp`];
    expect(v, `step ${s.step} holds ${ID}.stamp`).toBeDefined();
    return v!.map(Number);
  });
}
export function firstStepOutOfAgentOrder(stamps: number[][]): number | null {
  for (let k = 0; k < stamps.length; k++) {
    const s = stamps[k]!;
    if (s.length !== AGENTS || s.some((x, a) => x !== s[0]! + a)) return k;
    if (k > 0 && s[0]! !== stamps[k - 1]![0]! + AGENTS) return k;
  }
  return null;
}
