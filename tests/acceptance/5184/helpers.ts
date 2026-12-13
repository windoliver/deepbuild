import { FULL, TIMEOUT, failsNaming, fromStep, hashAt, inconclusive, machineReading, none, p95, playMatch, rowsFailing, sameHashes, useBuilds, useChildren, useTemp, wakeSteps, worldRows, type Copy4039, type MatchAsk } from '../4039/helpers.ts';
import { AWAKE, LATE, RAN, STEADY_FROM, STRIKE_STEPS, STRUCK, SKIPS_ISLAND_EDGES, WINDOW, WORLD, awakeIds, idleIds, stackIds, type Planted } from './fixtures.ts';

export { FULL, TIMEOUT, failsNaming, inconclusive, machineReading, none, p95, playMatch, rowsFailing, sameHashes, useBuilds, useChildren, useTemp, worldRows };
export type { Copy4039 };

export const AC = {
  1: 'AC1 #5184.ea3e64e1',
  2: 'AC2 #5184.da4ad503',
  3: 'AC3 #5184.904089a3',
} as const;

export function playPlanted(bin: string, evidence: string, what: string, ask: Omit<MatchAsk, 'planted'>): Promise<Copy4039[]> {
  return playMatch(bin, evidence, what, { ...ask, planted: SKIPS_ISLAND_EDGES as string as Planted });
}

export function strikeFailures(held: Copy4039, onTime: Copy4039, what: string): string[] {
  if (held.rolledBack === null) return [`${what}: copy 1 reports no rollbacks (rolled_back: [{from, to, restored}]); its report holds ${Object.keys(held.raw).join(', ')}`];
  const r = held.rolledBack.find((x) => x.to === LATE);
  if (!r) return [`${what}: copy 1 didn't roll back to step ${LATE} once player 2's message for it arrived after step ${RAN}; it rolled back ${JSON.stringify(held.rolledBack).slice(0, 400)}`];
  const f: string[] = [];
  const depth = r.from - r.to + 1;
  if (depth < 8 || depth > WINDOW + 1) f.push(`${what}: copy 1 rolled back ${depth} match steps, from ${r.from} to ${r.to}, not 8`);
  const woke = wakeSteps(held, stackIds);
  const never = stackIds.filter((b) => woke.get(b)!.length === 0);
  const first = [...new Set(stackIds.filter((b) => woke.get(b)!.length > 0).map((b) => Math.min(...woke.get(b)!)))].sort((a, b) => a - b);
  if (never.length) f.push(`${what}: ${never.length} of the ${STRUCK} stacked bodies never woke in copy 1's confirmed run, the first ${never[0]}`);
  else if (first.length !== 1) f.push(`${what}: the ${STRUCK} stacked bodies first woke at steps ${first.join(', ')}, not all at one step`);
  else if (first[0]! < r.to || first[0]! > r.from) f.push(`${what}: the plate struck the ${STRUCK} stacked bodies awake at step ${first[0]}, outside the rolled-back steps ${r.to} to ${r.from}`);
  const idleWoke = [...wakeSteps(held, idleIds)].filter(([, steps]) => steps.some((s) => s >= STEADY_FROM && s <= r.from));
  if (idleWoke.length) f.push(`${what}: ${idleWoke.length} resting bodies besides the ${STRUCK} stacked ones woke between step ${STEADY_FROM} and step ${r.from}, the first ${idleWoke[0]![0]}, so the strike didn't wake exactly ${STRUCK}`);
  const restored = held.restoredAt.get(LATE);
  const want = hashAt(onTime, LATE - 1);
  if (!restored) f.push(`${what}: copy 1's rollback to step ${LATE} reports no restored state (rolled_back[].restored: {hash, awake: {${WORLD}: [body IDs]}})`);
  else {
    if (want === undefined || restored.hash !== want) f.push(`${what}: the state copy 1 restored for step ${LATE} hashes to ${restored.hash}, not ${String(want)}, the on-time run's full-state hash after the pre-impact step ${LATE - 1}`);
    const awake = new Set(restored.awake);
    const struck = stackIds.filter((b) => awake.has(b));
    if (struck.length) f.push(`${what}: ${struck[0]} is awake after the rollback to step ${LATE}, though it rested asleep at the pre-impact step (${struck.length} of the ${STRUCK} stacked bodies are awake)`);
    const stopped = awakeIds.filter((b) => !awake.has(b));
    if (stopped.length) f.push(`${what}: ${stopped[0]} is asleep after the rollback to step ${LATE}, though the ${AWAKE} awake bodies never sleep (${stopped.length} of them are)`);
    const extra = restored.awake.filter((b) => !awakeIds.includes(b));
    if (extra.length) f.push(`${what}: ${extra[0]} is awake after the rollback to step ${LATE}, though only the ${AWAKE} awake bodies were then (${extra.length} more are)`);
  }
  f.push(...sameHashes(fromStep(held, LATE), onTime, `${what}: copy 1 re-stepped from step ${LATE} and the on-time run`, STRIKE_STEPS - LATE - 3 * WINDOW));
  return f;
}
