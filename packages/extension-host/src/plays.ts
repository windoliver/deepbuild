// The plays a running check's `deep.canvas.play` may make (Check input: extension reads, #184): what its input gives,
// the plays it made, (#832) what a catalog.dominance check's pairs take and what a pass of it must have played, and
// (#1047) where each play started, so a pass whose run started anywhere but where its input gives is refused.
import { createHash, randomUUID } from 'node:crypto';
import { leaseInTurn, replicaLease, type LeaseKind, type LeaseTable } from '@deepbuild/leases';
import type { CheckResult } from '@deepbuild/conformance';
import { isPlain } from './host-shared.js';
import type { DrawnFrames } from './seen-frames.js';

/**
 * What a check's input gives `deep.canvas.play` (Check input: extension reads, #184): the piece, the seed, the runs (20
 * by default), the bots and the recorded tracks it may play; a playtest's input holds more, which the host ignores.
 */
interface PlayInput { piece?: unknown; seed?: unknown; runs?: unknown; held_out?: unknown; bots?: unknown; tracks?: unknown; play?: unknown; subject?: unknown; clock?: unknown; from?: unknown; off?: { catalog: unknown; table: unknown; rows: number } }
/**
 * One play a running check made: its seed, its bot, its track's hash, whether it read values, and (#1047) the save its
 * run gave it to start from, none for a play from step 0, with the step it started at, its first checkpoint's.
 */
export interface Played { seed: number; bot: unknown; track: string; values: boolean; off?: number; from: string | undefined; first: number }
interface PlayingRun<E> extends Running { ext: E; drawn: DrawnFrames }
export class Plays<E> {
  private readonly runs = new Map<string, PlayingRun<E> & { ended: () => void }>();
  private last: Promise<void> = Promise.resolve();

  async begin(scope: string, begun: Running & { ext: E }, leased: boolean): Promise<void> {
    const run = { ...begun, drawn: new Map() };
    if (!run.input) return;
    if (leased) {
      this.runs.set(scope, { ...run, ended: () => undefined });
      return;
    }
    const before = this.last;
    let ended = (): void => undefined;
    this.last = new Promise((done) => { ended = done; });
    await before;
    this.runs.set(scope, { ...run, ended });
  }

  of(scope: string | undefined, ext: E): PlayingRun<E> | undefined {
    return scope === undefined ? [...this.runs.values()].find((r) => r.ext === ext) : this.runs.get(scope);
  }

  end(scope: string): void {
    this.runs.get(scope)?.ended();
    this.runs.delete(scope);
  }
}
/**
 * #832: what a catalog.dominance check's plays may take: the named playtest's input with its pairs' seeds in place of
 * its runs, its first bot alone, and an `off` on the input's catalog and table, a row of those its carried record names.
 */
export function playInput(spec: { play?: unknown; dominance?: unknown; catalogs?: unknown }): PlayInput | undefined {
  if (!isPlain(spec.play)) return undefined;
  const play = spec.play as PlayInput;
  if (!isPlain(spec.dominance)) return play;
  const d = spec.dominance as { catalog?: unknown; table?: unknown; pairs?: unknown };
  const carried = (isPlain(spec.catalogs) ? spec.catalogs : {}) as Record<string, { record?: { tables?: { name?: unknown; ids?: unknown }[] } }>;
  const ids = (typeof d.catalog === 'string' ? carried[d.catalog]?.record?.tables ?? [] : []).find((t) => t?.name === d.table)?.ids;
  return { ...play, runs: typeof d.pairs === 'number' ? d.pairs : 200, bots: Array.isArray(play.bots) ? play.bots.slice(0, 1) : [], off: { catalog: d.catalog, table: d.table, rows: Array.isArray(ids) ? ids.length : 0 } };
}
/** JSON with every object's keys sorted, so two values parsed apart compare. */
export const canonical = (v: unknown): string => JSON.stringify(v, (_k, x: unknown) => (isPlain(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))) : x));
/** Run i's seed: hash(the check's seed, i), the first 8 bytes of SHA-256(seed as u64 LE, i as u32 LE) big-endian, shifted right 11 bits to stay a JSON-safe integer. */
export function runSeed(seed: number, i: number): number {
  const b = Buffer.alloc(12);
  b.writeBigUInt64LE(BigInt(seed));
  b.writeUInt32LE(i, 8);
  return Number(createHash('sha256').update(b).digest().readBigUInt64BE(0) >> 11n);
}
export function holdToInput(id: string, run: Record<string, unknown>, input: PlayInput, clocks: unknown[] = [input.clock]): void {
  for (const [field, name, given] of [['play', 'play interface', [input.play]], ['subject', 'subject', [input.subject]], ['clock', 'clock script', clocks]] as const) {
    if (run[field] !== undefined && !given.some((v) => canonical(run[field]) === canonical(v))) throw Error(`deep.canvas.play: the ${name} isn't the one ${id}'s check input gives`);
  }
}
/** #1047: a `from` as plays and inputs compare it: none, or its save. */
const saveOf = (from: unknown): string | undefined => (from === undefined || from === null ? undefined : canonical(from));
/** #1047: where a play started: the save its run gave it, and the step of its reply's first checkpoint. */
export function startedAt(run: Record<string, unknown>, reply: Record<string, unknown>): Pick<Played, 'from' | 'first'> {
  const first = Array.isArray(reply.checkpoints) ? (reply.checkpoints[0] as { step?: unknown } | undefined)?.step : undefined;
  return { from: saveOf(run.from), first: typeof first === 'number' ? first : 0 };
}
/**
 * What the plays of one run of a passed result lack (#184): a play at all, or values read; and (#1047) a start from
 * what the check's input gives, the save of its `from` or step 0 without one, naming the step a play started at.
 */
function lackOf(plays: Played[], input: PlayInput): string | undefined {
  if (!plays.length) return ': it was never played';
  const elsewhere = plays.find((p) => p.from !== saveOf(input.from));
  if (elsewhere) return ` started from what its input gives: it started at step ${elsewhere.first}`;
  return plays.some((p) => p.values) ? undefined : '\'s values: its play read none';
}
export function feelProbe(bot: unknown, play: unknown, kind: 'side.feel' | 'controls.agree'): boolean {
  const policy = isPlain(bot) && Object.keys(bot).length === 1 && isPlain(bot.policy) ? bot.policy : undefined;
  const actions = isPlain(play) && (kind === 'controls.agree' || isPlain(play.side)) && isPlain(play.actions) ? play.actions : undefined;
  if (!policy || !actions || Object.keys(policy).length !== 1 || !isPlain(policy.keys)) return false;
  const named = kind === 'controls.agree' ? Object.keys(actions) : ['move', 'jump'];
  const controls = named.map((name) => (isPlain(actions[name]) ? actions[name].control : undefined));
  return Object.keys(policy.keys).every((control) => controls.includes(control));
}
function unprobed(played: Played[], result: CheckResult): string[] {
  const probes = played.filter((p) => p.values);
  const lacks = probes.filter((p) => !result.evidence.includes(p.track)).map((p) => `a probe's track ${p.track} among its evidence`);
  return result.testsRun === probes.length ? lacks : [...lacks, `counting its ${probes.length} probes: it counted ${result.testsRun}`];
}
/** A bot as a play runs it: without the authorship, bands and expectations a check's input adds (#184, #555). */
export const botOf = (bot: unknown): unknown => (isPlain(bot) ? Object.fromEntries(Object.entries(bot).filter(([k]) => k !== 'by' && k !== 'share' && k !== 'expect' && k !== 'laps')) : bot);
/**
 * #832: what a passed catalog.dominance run lacks: each pair's with-run, at hash(seed, i) with the first bot, and each
 * row's without-run at that seed with the row's offers off, each played with values and its track among the evidence,
 * and testsRun counting rows × pairs.
 */
function unpaired(played: Played[], input: PlayInput & { seed: number; off: { rows: number } }, pairs: number, result: CheckResult): string[] {
  const bot = Array.isArray(input.bots) && input.bots.length ? canonical(botOf(input.bots[0])) : undefined;
  const lacks: string[] = [];
  for (let i = 0; i < pairs; i++) {
    const seed = runSeed(input.seed, i);
    for (const row of [undefined, ...Array.from({ length: input.off.rows }, (_, r) => r)]) {
      const name = row === undefined ? `pair ${i}'s with-run (seed ${seed})` : `row ${row}'s pair ${i} without-run (seed ${seed})`;
      const p = played.find((x) => x.seed === seed && x.bot === bot && x.off === row);
      if (!p) lacks.push(`${name}: it was never played`);
      else if (!p.values) lacks.push(`${name}'s values: its play read none`);
      else if (!result.evidence.includes(p.track)) lacks.push(`${name}'s track among its evidence`);
    }
  }
  if (result.testsRun !== pairs * input.off.rows) lacks.push(`counting its ${pairs * input.off.rows} pairs: it counted ${result.testsRun}`);
  return lacks;
}

export const BAND_LAST_LOOK = 8;
export const banded = (input: PlayInput): boolean => Array.isArray(input.bots) && input.bots.some((b) => isPlain(b) && (b['share'] !== undefined || b['laps'] !== undefined));
export interface Running { input: PlayInput | undefined; played: Played[]; tracks: Set<string>; shell?: boolean; feel?: 'side.feel' | 'controls.agree'; heldOut?: number[] }
const botsOf = (input: PlayInput): (string | undefined)[] => (Array.isArray(input.bots) && input.bots.length ? input.bots.map((b) => canonical(botOf(b))) : [undefined]);
const asksModel = (bots: unknown, b: number): boolean => Array.isArray(bots) && isPlain(bots[b]) && 'model' in bots[b];
export function heldOutSeeds(seed: number, input: PlayInput | undefined): number[] {
  const count = input?.held_out ?? 20;
  return Array.from({ length: Number.isInteger(count) && (count as number) >= 0 && (count as number) <= 65_535 ? count as number : 0 }, (_, i) => runSeed(seed, i));
}
export function runningOf(kind: string, input: PlayInput | undefined, heldOutSeed: number | undefined): Running {
  const shell = isPlain(input) && ['journeys', 'devices', 'sizes'].some((k) => k in input);
  return { input, played: [], tracks: new Set(), shell, ...(heldOutSeed === undefined ? {} : { heldOut: heldOutSeeds(heldOutSeed, input) }), ...(kind === 'side.feel' || kind === 'controls.agree' ? { feel: kind } : {}) };
}
type HeldOutRow = { bot?: unknown; seed?: unknown; track?: unknown };
const heldOutRows = (result: CheckResult & { held_out?: unknown }): HeldOutRow[] => (Array.isArray(result.held_out) ? result.held_out : []);
export function mislisted({ input, played, heldOut }: Running, result: CheckResult): { test: string; message: string }[] {
  if (!heldOut || !input) return [];
  const bots = botsOf(input);
  return bots.flatMap((bot, b) => heldOutRows(result).filter((row) => row.bot === b).flatMap(({ seed, track }, i) => {
    const plays = played.filter((p) => p.track === track && (bot === undefined || p.bot === bot));
    if (heldOut.includes(seed as number) && plays.some((p) => p.seed === seed)) return [];
    const test = `bot ${b} held-out run ${i}`;
    return [{ test, message: `playtest.replay: ${test}: its result lists seed ${String(seed)}, and its track ${String(track)} was played from ${plays.length ? `seed ${[...new Set(plays.map((p) => p.seed))].join(', ')}` : 'no seed'}` }];
  }));
}
export function unplayed(running: Running | undefined, result: CheckResult): string[] {
  const input = running?.input;
  if (!running || typeof input?.seed !== 'number') return [];
  if (running.shell || running.feel) return running.feel ? unprobed(running.played, result) : [];
  const runs = typeof input.runs === 'number' ? input.runs : 20;
  if (input.off) return unpaired(running.played, input as PlayInput & { seed: number; off: { rows: number } }, runs, result);
  const bots = botsOf(input);
  const lacks: string[] = [];
  const byTrack = new Map<string, string[]>();
  let counted = 0;
  bots.forEach((bot, b) => {
    const playedRun = (i: number): boolean => running.played.some((p) => p.seed === runSeed(input.seed as number, i) && (bot === undefined || p.bot === bot));
    let looked = runs;
    while (banded(input) && looked < runs * BAND_LAST_LOOK && playedRun(looked)) looked *= 2;
    const runsOf = [...Array.from({ length: looked }, (_, i) => ({ seed: runSeed(input.seed as number, i), run: `run ${i}` })), ...(running.heldOut ?? []).map((seed, i) => ({ seed, run: `held-out run ${i}` }))];
    counted += runsOf.length;
    const listed = new Set(heldOutRows(result).filter((row) => row.bot === b).map((row) => row.seed));
    for (const { seed, run } of runsOf) {
      const name = `${bots.length > 1 || bot !== undefined ? `bot ${b} ` : ''}${run} (seed ${seed})`;
      if (running.heldOut?.includes(seed) && !listed.has(seed)) lacks.push(`${name} in its held_out list`);
      const plays = running.played.filter((p) => p.seed === seed && (bot === undefined || p.bot === bot));
      const lack = lackOf(plays, input);
      if (lack) lacks.push(`${name}${lack}`);
      else {
        const { track } = plays.at(asksModel(input.bots, b) ? -1 : 0)!;
        byTrack.set(track, [...(byTrack.get(track) ?? []), name]);
      }
    }
  });
  for (const [track, names] of byTrack) {
    const copies = result.evidence.filter((e) => e === track).length;
    if (copies >= names.length) continue;
    if (!copies) lacks.push(...names.map((n) => `${n}'s track among its evidence`));
    else lacks.push(`a copy of its track for each of ${names.join(', ')}, which recorded the same track: ${copies} of ${names.length} among its evidence`);
  }
  if (result.testsRun !== counted) lacks.push(`counting its ${counted} runs: it counted ${result.testsRun}`);
  return lacks;
}

type Replica = (call: Record<string, unknown>) => Promise<Record<string, unknown>>;
export function replicaOf(replica: Replica | undefined): Replica {
  if (!replica) throw Error('deep.canvas: this hub has no replica');
  return replica;
}
const poolOf = (kinds: readonly LeaseKind[], name: string): number => Number(/^pool\((\d+)\)$/.exec(kinds.find((k) => k.name === name)?.match ?? '')?.[1]);

export const replicaPool = async (table: LeaseTable | undefined): Promise<number> => poolOf(table ? await table.kinds() : [], 'replica');

export async function replicasFor(table: LeaseTable | undefined, running: unknown, want: unknown): Promise<{ at_once: number; why: string }> {
  if (!running) throw Error('deep.canvas.replicas: only a running check asks for replicas');
  if (!Number.isSafeInteger(want) || (want as number) < 1) throw Error(`deep.canvas.replicas takes the count of runs to play, at least 1, not ${String(want)}`);
  const declared = await replicaPool(table);
  const n = declared >= 1 ? declared : replicaLease().cap;
  return { at_once: Math.min(want as number, n), why: `the replica lease allows ${n} at once on this machine, the lesser of its performance cores less two and its free memory over 500 MB, never under one; checks running at once take turns for them` };
}

export const draws = (run: Record<string, unknown>): boolean => [run.frames, run.sees].some((steps) => Array.isArray(steps) && steps.length > 0);

export async function inTurn<T>(table: LeaseTable | undefined, holder: string, drawing: boolean, oneHolder: boolean, wanted: () => boolean, play: (lease?: string) => Promise<T>): Promise<T> {
  const kinds = table ? await table.kinds() : [];
  if (!table || !(poolOf(kinds, 'replica') >= 1)) return play();
  const gpu = drawing && kinds.some((k) => k.name === 'gpu') ? await leaseInTurn(table, { holder }, { host: 'local', kind: 'gpu', key: 'gpu' }, 'shared', false, wanted) : undefined;
  try {
    const lease = await leaseInTurn(table, { holder }, { host: 'local', kind: 'replica', key: `play:${randomUUID()}` }, 'exclusive', oneHolder, wanted);
    try {
      return await play(lease);
    } finally {
      await table.release(lease, []);
    }
  } finally {
    if (gpu) await table.release(gpu, []);
  }
}
