import { cpus, loadavg } from 'node:os';
import { FULL, TIMEOUT, Script, failsNaming, isObject, none, num, obj, once, presented, putEvidence, runShow, scenario, show, str, useBuilds, useChildren, useTemp } from '../549/helpers.ts';
import { copiesOf, hashesOf, inconclusive, matchCall, referenceMacProblem, replayCall, sameHashes, type Copy551, type RelayAsk } from '../551/helpers.ts';
import { ACTIVE, LATE, RAN, STRIKE_STEPS, STRUCK, WINDOW, WORLD, rulesProgram, spinnerIds, wallIds, type JsonObject, type JsonValue, type Planted, type Plays } from './fixtures.ts';

export { FULL, TIMEOUT, failsNaming, inconclusive, none, once, sameHashes, useBuilds, useChildren, useTemp };

export const AC = {
  1: 'AC1 #4039.1ee854d3',
  2: 'AC2 #4039.a95ba59c',
  3: 'AC3 #4039.cfe32e39',
  4: 'AC4 #4039.4edb926a',
} as const;

export interface CheckpointRow {
  world: string;
  step: number;
  bytes: number;
  saveMs: number;
  activeBodies: number;
  stateChanges: number;
  activeContacts: number;
  dirtyConstraints: number;
}
export interface Restored { hash: string; awake: string[] }
export interface Copy4039 extends Copy551 { checkpoints: CheckpointRow[] | null; restoredAt: Map<number, Restored | null> }

export function checkpointRowsOf(c: Copy551, what: string): CheckpointRow[] | null {
  const raw = c.raw['rollback_checkpoints'];
  if (!Array.isArray(raw)) return null;
  return raw.map((x, i) => {
    const r = obj(x, `${what}: rollback_checkpoints[${i}]`);
    const at = `${what}: rollback_checkpoints[${i}]`;
    return {
      world: str(r['world'], `${at}.world`), step: num(r['step'], `${at}.step`), bytes: num(r['bytes'], `${at}.bytes`), saveMs: num(r['save_ms'], `${at}.save_ms`),
      activeBodies: num(r['active_bodies'], `${at}.active_bodies`), stateChanges: num(r['state_changes'], `${at}.state_changes`),
      activeContacts: num(r['active_contacts'], `${at}.active_contacts`), dirtyConstraints: num(r['dirty_constraints'], `${at}.dirty_constraints`),
    };
  });
}

function restoredOf(c: Copy551): Map<number, Restored | null> {
  const out = new Map<number, Restored | null>();
  const list = Array.isArray(c.raw['rolled_back']) ? c.raw['rolled_back'] : [];
  for (const x of list) {
    if (!isObject(x) || typeof x['to'] !== 'number') continue;
    const r = x['restored'];
    const awake = isObject(r) && isObject(r['awake']) ? r['awake'][WORLD] : undefined;
    out.set(x['to'], isObject(r) && typeof r['hash'] === 'string' && Array.isArray(awake) && awake.every((a) => typeof a === 'string') ? { hash: r['hash'], awake: awake as string[] } : null);
  }
  return out;
}

export interface MatchAsk { document: JsonObject; steps: number; plays: Plays; relay?: RelayAsk; ring?: 'full'; planted?: Planted }

export async function playMatch(bin: string, evidence: string, what: string, ask: MatchAsk): Promise<Copy4039[]> {
  putEvidence(evidence, rulesProgram().bytes);
  const doc = String(ask.document['id']);
  const s = new Script();
  s.present(doc, ask.document);
  const m = s.add(matchCall(doc, ask.steps, { plays: ask.plays, ...(ask.relay ? { relay: ask.relay } : {}), ...(ask.ring ? { ring: ask.ring } : {}) }));
  const sc = scenario({ evidence, docs: [{ id: doc }], calls: s.calls });
  const r = await runShow(bin, ask.planted ? { ...sc, planted: ask.planted } : sc, what);
  presented(r[0], `${what}: the yard piece`);
  return copiesOf(r[m], 2, what).map((c) => ({ ...c, checkpoints: checkpointRowsOf(c, `${what} copy ${c.player}`), restoredAt: restoredOf(c) }));
}

export async function replayRecords(bin: string, evidence: string, document: JsonObject, copies: readonly Copy551[], steps: number, every: number, what: string): Promise<Map<number, string>[]> {
  putEvidence(evidence, rulesProgram().bytes);
  const doc = String(document['id']);
  const s = new Script();
  s.present(doc, document);
  const calls = copies.map((c) => s.add(replayCall(doc, (c.record?.raw['track'] ?? []) as JsonValue[], steps, every), 0.5));
  const r = await runShow(bin, scenario({ evidence, docs: [{ id: doc }], calls: s.calls }), what);
  presented(r[0], `${what}: the yard piece`);
  return copies.map((c, i) => hashesOf(r[calls[i]!], `${what}: the replay of copy ${c.player}'s record`));
}

export function rowsFailing(c: Copy4039, what: string): string[] {
  return c.checkpoints === null ? [`${what}: copy ${c.player} reports no physics rollback checkpoints (rollback_checkpoints: [{world, step, bytes, save_ms, active_bodies, state_changes, active_contacts, dirty_constraints}]); its report holds ${Object.keys(c.raw).join(', ')}`] : [];
}

export const worldRows = (c: Copy4039): CheckpointRow[] => (c.checkpoints ?? []).filter((r) => r.world === WORLD);

export function p95(values: readonly number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.ceil(0.95 * sorted.length) - 1)] ?? Number.NaN;
}

export function machineReading(): { load1: number; cores: number; machine: string } {
  return { load1: Number((loadavg()[0] ?? 0).toFixed(2)), cores: cpus().length, machine: referenceMacProblem() ?? 'a reference Mac' };
}

export function wakeSteps(c: Copy551, bodies: readonly string[]): Map<string, number[]> {
  const out = new Map<string, number[]>(bodies.map((b) => [b, [] as number[]]));
  for (const r of c.occurrences ?? []) {
    if (r['item'] !== WORLD || r['kind'] !== 'wake' || typeof r['a'] !== 'string') continue;
    out.get(r['a'])?.push(r['step'] as number);
  }
  return out;
}

export const hashAt = (c: Copy551, step: number): string | undefined => c.hashes.find((h) => h.step === step)?.hash;
export const fromStep = (c: Copy551, step: number): Copy551 => ({ ...c, hashes: c.hashes.filter((h) => h.step >= step) });

export function strikeFailures(held: Copy4039, onTime: Copy4039, what: string): string[] {
  if (held.rolledBack === null) return [`${what}: copy 1 reports no rollbacks (rolled_back: [{from, to, restored}]); its report holds ${Object.keys(held.raw).join(', ')}`];
  const r = held.rolledBack.find((x) => x.to === LATE);
  if (!r) return [`${what}: copy 1 didn't roll back to step ${LATE} once player 2's message for it arrived after step ${RAN}; it rolled back ${show(held.rolledBack, 400)}`];
  const f: string[] = [];
  const depth = r.from - r.to + 1;
  if (depth < 8 || depth > WINDOW + 1) f.push(`${what}: copy 1 rolled back ${depth} match steps, from ${r.from} to ${r.to}, not 8`);
  const woke = wakeSteps(held, wallIds);
  const never = wallIds.filter((b) => woke.get(b)!.length === 0);
  const first = [...new Set(wallIds.filter((b) => woke.get(b)!.length > 0).map((b) => Math.min(...woke.get(b)!)))].sort((a, b) => a - b);
  if (never.length) f.push(`${what}: ${never.length} of the ${STRUCK} wall bodies never woke in copy 1's confirmed run, the first ${never[0]}`);
  else if (first.length !== 1) f.push(`${what}: the ${STRUCK} wall bodies first woke at steps ${first.join(', ')}, not all at one step`);
  else if (first[0]! < r.to || first[0]! > r.from) f.push(`${what}: the projectile struck the ${STRUCK} wall bodies awake at step ${first[0]}, outside the rolled-back steps ${r.to} to ${r.from}`);
  const restored = held.restoredAt.get(LATE);
  const want = hashAt(onTime, LATE - 1);
  if (!restored) f.push(`${what}: copy 1's rollback to step ${LATE} reports no restored state (rolled_back[].restored: {hash, awake: {${WORLD}: [body IDs]}})`);
  else {
    if (want === undefined || restored.hash !== want) f.push(`${what}: the state copy 1 restored for step ${LATE} hashes to ${restored.hash}, not ${String(want)}, the on-time run's full-state hash after the pre-impact step ${LATE - 1}`);
    const awake = new Set(restored.awake);
    const struck = wallIds.filter((b) => awake.has(b));
    if (struck.length) f.push(`${what}: ${struck[0]} is awake after the rollback to step ${LATE}, though it slept at the pre-impact step (${struck.length} of the ${STRUCK} struck wall bodies are awake)`);
    const stopped = spinnerIds.filter((b) => !awake.has(b));
    if (stopped.length) f.push(`${what}: ${stopped[0]} is asleep after the rollback to step ${LATE}, though the ${ACTIVE} spinners never sleep (${stopped.length} of them are)`);
  }
  f.push(...sameHashes(fromStep(held, LATE), onTime, `${what}: copy 1 re-stepped from step ${LATE} and the on-time run`, STRIKE_STEPS - LATE - 3 * WINDOW));
  return f;
}
