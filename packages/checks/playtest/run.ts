// One playtest (Check input: playtest): each bot's runs, run i at hash(the check's seed, i), each played headless in a
// replica through `play`, judged from what it recorded, then its track played again without its bot, which must reach
// the same full-state hashes. Evidence for each run: its track by hash and its frames by hash, its first, its
// outcome's and any the input asks for. testsRun counts runs; a failure names its run (`bot <b> run <i>`) and starts
// with its code. Before any run, each bot plays no step at the check's own seed: a bot the piece can't take, such as a
// policy naming a control it doesn't declare, is refused there by the replica, and the check ends with no run counted.
// From a save (#1047), `from: {save}`, every run and its replay start at the save's step, where the piece is restored
// as opening a save does, once logic.layout has checked the save against the piece; a save it refuses ends the check
// with no run counted, INVALID. A run's steps are the piece's own, so they count on from the save's.
// With a play interface (#555), the interface is played first for no step, so a name the piece publishes no array of
// the right type for fails play.missing before any run; goals are expressions over its names; a name's range fails a
// run that publishes a value outside it with play.out_of_range; and each bot's bands and expectations hold over its runs.
import { createHash } from 'node:crypto';
import type { CheckResult, Failure } from '@deepbuild/conformance';
import { crossed, figure, fewestRuns, lastLook, LOOKS_AFTER_FIRST, readableAt, readShare, wilson, type Band } from './band.ts';
import { kindOf, lower, partyLegs, refusal } from './bots.ts';
import { declared, everyTest, gateTest, goalTest, regionTest, legalPaths, linkOffGrid, linksOf, lockRefusal, outOfRange, partyOf, ranged, rowAt, ruleTest, type Home, type Laps, type Party } from './iface.ts';
import { firstDiffering, FLICKS, goalsHeld, holdSteps, measured, noUnit, outcomeOf, rulesRead, startOf, type Broken, type Held, type Judged, type Rules } from './judge.ts';
import { actingSteps, modelReplies, type Ask } from './model.ts';
import { fieldRead, inField, lapsOf, raceBroken } from './race.ts';
import { Roam, type Finding } from './roamer.ts';
import { seesFrame, sightReading } from './sight.ts';
import { onReferenceMac, soakFailure, windowsOf } from './soak.ts';
import { unplayable } from './subject.ts';
import type { Bot, Outcome, Play, PlayAnswer, PlayRun, PlaytestInput, RaceField, SeenFrame, Span } from './types.ts';

/** Runs played at once without a replica lease to ask: two at a time. */
const AT_ONCE = 2;

type Replicas = (want: number) => Promise<unknown>;
async function grantOf(replicas: Replicas, want: number): Promise<{ at_once: number; why: string }> {
  const got = (await replicas(want).catch((e: unknown) => ({ error: String((e as Error)?.message ?? e) }))) as { at_once?: unknown; why?: unknown } | null | undefined;
  const n = got?.at_once;
  if (typeof n !== 'number' || !Number.isSafeInteger(n) || n < 1) return { at_once: AT_ONCE, why: `the replica lease gave no count (${JSON.stringify(got).slice(0, 200)}): ${AT_ONCE} at a time` };
  return { at_once: n, why: String(got?.why ?? 'the replica lease gave no reason') };
}

/** Run i's seed: hash(the check's seed, i), the first 8 bytes of SHA-256(seed as u64 LE, i as u32 LE) big-endian, shifted right 11 bits to stay a JSON-safe integer. */
export function runSeed(seed: number, i: number): number {
  const b = Buffer.alloc(12);
  b.writeBigUInt64LE(BigInt(seed));
  b.writeUInt32LE(i, 8);
  return Number(createHash('sha256').update(b).digest().readBigUInt64BE(0) >> 11n);
}

export const failure = (test: string, message: string, assertion = true): Failure => ({ test, file: '', line: 0, stack: null, assertion, message });
/** A span or a stuck rule's time as the piece's steps. */
export const steps = (s: Span, step: number): number => (typeof s === 'number' ? Math.round((s * FLICKS) / step) : s.steps);

/** A run played and replayed; a model bot's run carries how its replay ends by the same rule. */
type Lapped = Map<string, Laps>;
interface Ran { laps: Lapped; test: string; bot: number; heldOut: boolean; seed: number; outcome: Outcome; first: PlayAnswer; replay: PlayAnswer; holds: Map<string, Held>; reached: Map<string, number>; model?: { replayed: Outcome }; seen?: SeenFrame[]; roamed?: { roam: Roam; findings: Finding[]; unreproduced: Map<Finding, string> } }

export const ended = (failures: Failure[], evidence: string[] = [], testsRun = 0): CheckResult => ({ outcome: 'failed', testsRun, failures, evidence, read: [], mask: null });
/** A refusal's words led by the code the replica names: the host's message without its prefix, or a replica's error. */
export function said(e: unknown): string {
  const raw = String((e as Error)?.message ?? e);
  try {
    const j = JSON.parse(raw) as { code?: unknown; message?: unknown };
    if (typeof j?.code === 'string') return `${j.code}: ${String(j.message ?? '')}`;
  } catch { /* not a replica's error as JSON */ }
  return raw.replace(/^deep\.canvas\.play: (?:refused: )?/, '');
}

export function toldRefusal(e: unknown, refused = 'refused'): string {
  const why = said(e);
  return /^play\.(missing|self)/.test(why) ? why : `${refused}: ${why}`;
}

/** A run as the result lists it (#1048): counted false for a model bot's, whose runs count only through replay; each goal it reached with the step it held from and the step it was reached at (#4277). */
export interface RunShown { test: string; seed: number; track: string; outcome: Outcome; replay: string; frames: string[]; seen?: SeenFrame[]; counted: boolean; goals: Record<string, { from_step: number; step: number }>; laps?: Record<string, { ends: number[]; best: number | null }> }
export interface HeldOutShown extends RunShown { bot: number }

function holdRefusal(name: string, hold: Span | undefined, span: Span, step?: number): string | undefined {
  if (hold === undefined) return undefined;
  const shown = JSON.stringify(hold);
  if (typeof hold === 'number' ? !(hold > 0) : !(Number.isInteger(hold.steps) && hold.steps > 0)) return `the goal ${name}'s hold of ${shown} is no steps`;
  const longer = typeof hold === typeof span ? (typeof hold === 'number' ? hold > (span as number) : hold.steps > (span as { steps: number }).steps) : step !== undefined && holdSteps(hold, step) > steps(span, step);
  return longer ? `the goal ${name}'s hold of ${shown} is longer than the span of ${JSON.stringify(span)}` : undefined;
}

export async function runPlaytest(input: PlaytestInput, replica: Play, ask?: Ask, ruleSteps?: (play: PlayAnswer, goals: Judged[]) => number[], heldOutSeed?: number, replicas?: Replicas): Promise<CheckResult & { runs: RunShown[]; held_out?: HeldOutShown[]; roamer?: Finding[]; at_once?: number; at_once_why?: string }> {
  const { subject } = input;
  const unplayed = subject && unplayable(subject);
  if (unplayed) return { ...ended([failure('subject', unplayed, unplayed.startsWith('playtest.not_live'))]), runs: [] };
  const play: Play = subject ? (piece, run) => replica(piece, { ...run, subject }) : replica;
  const runs = input.runs ?? 20;
  const span = input.span ?? 120;
  const iface = input.play;
  // The interface, its goals and its bots, each refused before any run.
  const locked = iface && lockRefusal(iface);
  if (locked) return { ...ended([failure('play', `refused before any run: ${locked}`, false)]), runs: [] };
  const canvasForm = iface?.side ? 'side' : iface?.space ? 'space' : iface?.vehicle ? 'vehicle' : iface?.craft ? 'craft' : iface?.team ? 'team' : undefined;
  if (canvasForm && input.build !== undefined) return { ...ended([failure('play', `refused before any run: the ${canvasForm} form is the canvas's, and this playtest's subject is the game project's build ${input.build}`, false)]), runs: [] };
  let goals: Judged[];
  let reads: string[];
  const gated = new Map<string, { gates: string[]; laps: (values: Record<string, unknown[]>) => Laps }>();
  const homes: Homes = new Map();
  try {
    const tests = (input.goals ?? []).map((g) => {
      const why = holdRefusal(g.name, g.hold, span);
      if (why) throw Error(why);
      const w = g.when;
      if (typeof w !== 'string' && 'gates' in w) {
        const t = gateTest(w, iface);
        gated.set(g.name, { gates: w.gates, laps: t.laps });
        return { name: g.name, reads: t.reads, at: t.at, ...(g.hold !== undefined ? { hold: g.hold } : {}) };
      }
      if (typeof w !== 'string' && 'every' in w) {
        const { reads, at, away } = everyTest(w, iface);
        homes.set(g.name, away);
        return { name: g.name, reads, at, ...(g.hold !== undefined ? { hold: g.hold } : {}) };
      }
      return { name: g.name, ...(typeof w === 'string' ? goalTest(w, iface) : regionTest(w, iface)), ...(g.hold !== undefined ? { hold: g.hold } : {}) };
    });
    goals = tests;
    reads = tests.flatMap((t) => t.reads);
  } catch (e) {
    return { ...ended([failure('goals', `refused before any run: ${said(e)}`, false)]), runs: [] };
  }
  let rules: Rules;
  try {
    rules = {
      always: (input.always ?? []).map((r) => ({ name: r.name, when: ruleTest(r.name, r.when, iface) })),
      order: (input.order ?? []).map((r) => ({ name: r.name, first: ruleTest(r.name, r.first, iface), then: ruleTest(r.name, r.then, iface) })),
    };
  } catch (e) {
    const why = said(e);
    return { ...ended([failure('rules', why.startsWith('play.missing') ? why : `refused before any run: ${why}`, false)]), runs: [] };
  }
  reads.push(...rules.always.flatMap((r) => r.when.reads), ...rules.order.flatMap((r) => [...r.first.reads, ...r.then.reads]));
  for (const [b, bot] of input.bots.entries()) {
    const why = refusal(bot, iface);
    if (why) return { ...ended([failure(`bot ${b}`, `refused before any run: ${why}`, false)]), runs: [] };
    const unreadable = unreadableBand(b, bot, runs, input.race?.field);
    if (unreadable) return { ...ended([failure(`bot ${b}`, `refused before any run: ${unreadable}`, false)]), runs: [] };
  }
  const bounds = iface ? ranged(iface) : [];
  const links = iface && linksOf(iface);
  const party = partyOf(iface);
  const values = [...new Set([input.stuck?.measure, ...reads, ...bounds.map((r) => r.path), links?.rows, links?.count, party?.self, party?.pos, party?.alive].filter((v): v is string => v !== undefined))];
  const common = { span, values, ...(input.piece_seed ? { piece_seed: input.piece_seed } : {}), ...(input.clock ? { clock: input.clock } : {}), ...(iface ? { play: iface } : {}), ...(input.from ? { from: input.from } : {}) };
  // #1047: the step each run starts at: the save's, once the save has passed logic.layout below.
  let at = 0;
  const jobsOf = (b: number, from: number, to: number) => Array.from({ length: to - from }, (_, j) => ({ bot: input.bots[b]!, b, test: `bot ${b} run ${from + j}`, seed: runSeed(input.seed, from + j), heldOut: false }));
  const heldOut = heldOutSeed === undefined ? undefined : Array.from({ length: input.held_out ?? 20 }, (_, i) => runSeed(heldOutSeed, i));
  const heldOutJobs = () => input.bots.flatMap((bot, b) => (heldOut ?? []).map((seed, i) => ({ bot, b, test: `bot ${b} held-out run ${i}`, seed, heldOut: true })));
  const jobs = input.bots.flatMap((_, b) => jobsOf(b, 0, runs));
  const ran: Ran[] = [];
  let refused: Failure | undefined;
  // A model bot's prompt reads the interface's names, never one the brief hides from players.
  const hidden = new Set((iface?.['hidden'] as string[] | undefined) ?? []);
  const shownNames = iface ? Object.fromEntries(declared(iface).filter((d) => !hidden.has(d.name)).map((d) => [d.name, typeof d.at === 'string' ? d.at : d.at.name])) : {};
  const legal = iface && legalPaths(iface);
  const next = async (): Promise<void> => {
    for (let job = jobs.shift(); job && !refused; job = jobs.shift()) {
      const { test, seed } = job;
      const bot = lower(job.bot);
      let first: PlayAnswer;
      let rows: number[][] | undefined;
      let seen: SeenFrame[] | undefined;
      let roamed: Ran['roamed'];
      try {
        if ('model' in job.bot) {
          // A model bot's run: its replies, grown by playing to each of its turns and asking, then the run itself.
          const step = (await play(input.piece, { ...common, seed, bot, rows: [], span: { steps: 1 }, frames: [] })).step;
          const total = steps(span, step);
          const sees = seesFrame(job.bot);
          const asked = await modelReplies({
            bot: job.bot.model, steps: total, legal: legal!, names: shownNames, actions: Object.keys(iface?.actions ?? {}),
            playTo: (n, r) => play(input.piece, { ...common, values: [...new Set([...common.values, legal!.rows, legal!.count, ...Object.values(shownNames)])], seed, bot, rows: r, span: { steps: n }, frames: [], ...(sees ? { sees: [at + n - 1] } : {}) }),
            ask: ask ?? (async () => ({ text: '' })),
          });
          rows = asked.rows;
          if (sees) seen = asked.seen;
          first = await play(input.piece, { ...common, seed, bot, rows, frames: [at] });
        } else if ('roamer' in job.bot) {
          const roam = new Roam(job.bot.roamer, iface!);
          const played = (r: Partial<PlayRun>) => play(input.piece, { ...common, seed, frames: [], ...r });
          const out = await roam.run(test, seed, steps(span, step!), played);
          first = out.first;
          const unreproduced = new Map<Finding, string>();
          for (const f of out.findings) {
            const why = await roam.reproduces(f, played);
            if (why) unreproduced.set(f, why);
          }
          roamed = { roam, findings: out.findings, unreproduced };
        } else {
          first = await play(input.piece, { ...common, seed, bot, ...partyLegs(bot, input.goals, party), frames: [at] });
        }
      } catch (e) {
        refused = failure(test, `refused: ${String((e as Error)?.message ?? e)}`, false);
        return;
      }
      const stuck = input.stuck && { measure: input.stuck.measure, by: input.stuck.by ?? 1, within: steps(input.stuck.within ?? 10, first.step) };
      // A model run's stuck rule counts only the steps at which its track holds a bot entry, run and replay alike.
      const acting = rows ? actingSteps(rows) : undefined;
      const outcome = outcomeOf(first, goals, stuck, acting, party);
      const every = input.frames?.every ? steps(input.frames.every, first.step) : 0;
      const keep = [...new Set([at, outcome.step, ...(every ? Array.from({ length: Math.floor((first.steps - 1) / every) + 1 }, (_, n) => at + n * every) : [])])].filter((k) => k < at + first.steps);
      const replay = await play(input.piece, { ...common, ...(roamed ? { span: { steps: first.steps } } : {}), seed, track: first.entries, frames: keep });
      const holds = goalsHeld(first, goals);
      const reached = new Map([...holds].flatMap(([g, h]) => (h.step === undefined ? [] : [[g, h.step] as const])));
      const model = rows ? { replayed: outcomeOf(replay, goals, stuck, acting, party) } : undefined;
      const laps: Lapped = new Map([...gated].map(([g, t]) => [g, t.laps(first.values)]));
      ran.push({ laps, test, bot: job.b, heldOut: job.heldOut, seed, outcome, first, replay, holds, reached, ...(model ? { model } : {}), ...(seen ? { seen } : {}), ...(roamed ? { roamed } : {}) });
    }
  };
  // #1047: from a save, logic.layout checks the save against the piece before any run: a play of no step from it, which
  // the replica refuses, naming both layouts, when the save doesn't pass. The check then counts no run and is INVALID.
  if (input.from) {
    try {
      at = startOf(await play(input.piece, { seed: input.seed, span: { steps: 0 }, from: input.from, values: [], frames: [], ...(input.clock ? { clock: input.clock } : {}) }));
    } catch (e) {
      return { ...ended([failure('from', `refused before any run: ${said(e)}`, false)]), outcome: 'ran_nothing', runs: [] };
    }
  }
  // The interface taken by the piece before any run, then each bot: a play of no step at the check's own seed, which the
  // replica refuses, naming what, for a name the piece publishes no array of the right type for (play.missing), or a
  // bot the piece can't take, such as a policy on a control it doesn't declare.
  if (iface) {
    try {
      await play(input.piece, { seed: input.seed, span: { steps: 0 }, play: iface, values: [], frames: [] });
    } catch (e) {
      const why = said(e);
      return { ...ended([failure('play', why.startsWith('play.missing') ? why : `refused before any run: ${why}`, false)]), runs: [] };
    }
  }
  let step: number | undefined;
  for (const [b, bot] of input.bots.entries()) {
    try {
      const seeds = 'logic' in bot && 'policy' in bot.logic ? { seeds: [...Array.from({ length: runs * 2 ** LOOKS_AFTER_FIRST }, (_, i) => runSeed(input.seed, i)), ...(heldOut ?? [])] } : {};
      if (step === undefined || seesFrame(bot)) step = (await play(input.piece, { seed: input.seed, span: { steps: 0 }, bot: lower(bot), values: [], frames: [], ...seeds, ...(iface ? { play: iface } : {}) })).step;
    } catch (e) {
      refused = failure(`bot ${b}`, `refused before any run: ${said(e)}`, false);
      break;
    }
  }
  const longHold = (input.goals ?? []).map((g) => holdRefusal(g.name, g.hold, span, step)).find((why) => why);
  if (longHold && !refused) return { ...ended([failure('goals', `refused before any run: ${longHold}`, false)]), runs: [] };
  const granted = refused ? undefined : replicas ? await grantOf(replicas, jobs.length) : { at_once: AT_ONCE, why: `no replica lease to ask: ${AT_ONCE} at a time` };
  const together = { at_once: granted?.at_once ?? 0, at_once_why: granted?.why ?? 'refused before any run' };
  if (!refused) await Promise.all(Array.from({ length: together.at_once }, next));
  for (let look = 0, played = runs; look < LOOKS_AFTER_FIRST && !refused; look++, played *= 2) {
    jobs.push(...input.bots.flatMap((bot, b) => (undecided(bot, countedOf(ran, b), input.race?.field) ? jobsOf(b, played, played * 2) : [])));
    if (!jobs.length) break;
    await Promise.all(Array.from({ length: together.at_once }, next));
  }
  if (heldOut?.length && !refused) {
    jobs.push(...heldOutJobs());
    await Promise.all(Array.from({ length: together.at_once }, next));
  }
  const order = (r: Ran): number[] => r.test.split(' ').filter((w) => /^\d+$/.test(w)).map(Number);
  ran.sort((a, b) => Number(a.heldOut) - Number(b.heldOut) || order(a)[0]! - order(b)[0]! || order(a)[1]! - order(b)[1]!);

  const failures: Failure[] = [];
  const evidence: string[] = [];
  const happened = { locked: new Set<string>(), heldOut: new Set<string>() };
  for (const r of ran) {
    evidence.push(r.first.track, r.replay.track, ...[...r.first.frames, ...r.replay.frames, ...(r.seen ?? [])].map((f) => f.sha256));
    if (r.outcome.kind !== 'invalid') {
      const read = rulesRead(r.first, rules, ruleSteps?.(r.first, goals));
      for (const name of read.happened) happened[r.heldOut ? 'heldOut' : 'locked'].add(name);
      const again = read.broken.length ? rulesRead(r.replay, rules, ruleSteps?.(r.replay, goals)).broken : [];
      for (const b of read.broken) failures.push(failure(r.test, `${b.code}: ${r.test} (seed ${r.seed}): ${broke(b, again.find((x) => x.rule === b.rule && x.code === b.code)?.step)}`));
      for (const b of raceBroken(r.first)) failures.push(failure(r.test, `${b.code}: ${b.what} (${r.test}, seed ${r.seed})`));
    }
    // A model run's stuck, trap or over-budget outcome stands only when its track, played again without the model,
    // fails the same way at the same step; otherwise the run is refused.
    const o = r.outcome;
    const failing = o.kind === 'stuck' || o.kind === 'trap' || o.kind === 'over_budget';
    if (r.model && failing && (r.model.replayed.kind !== o.kind || r.model.replayed.step !== o.step)) {
      failures.push(failure(r.test, `refused: ${r.test} (seed ${r.seed}), a model bot's run, ended ${o.kind} at step ${o.step}, and its track played again without the model ends ${r.model.replayed.kind} at step ${r.model.replayed.step}, so it counts for nothing`, false));
      continue;
    }
    const message = o.kind === 'stuck' && seesFrame(input.bots[r.bot]!) ? undefined : told(r, gated, party);
    if (message) failures.push(failure(r.test, message, r.outcome.kind !== 'invalid'));
    if (r.roamed) failures.push(...roamerFailures(r, input.bots[r.bot]!));
    const budget = (input.bots[r.bot] as { jumper?: { budget?: { copies?: number } } }).jumper?.budget?.copies ?? 400;
    for (const c of (r.first.copies ?? []).filter((x) => x.copies > budget)) failures.push(failure(r.test, `playtest.over_budget: ${r.test} (seed ${r.seed}): the jumper played ${c.copies} copies for the link span ${c.from} to span ${c.to} from step ${at + c.step}, past its budget of ${budget}`));
    const differs = firstDiffering(r.first, r.replay);
    if (differs !== undefined) failures.push(failure(r.test, `playtest.replay: ${r.test} (seed ${r.seed}): its track played again without its bot first differs in the full-state hash at step ${differs}`));
    if (r.outcome.kind !== 'invalid') for (const [goal, again] of goalsHeld(r.replay, goals)) {
      const k = r.reached.get(goal);
      if (again.step !== k) failures.push(failure(r.test, `playtest.replay: ${r.test} (seed ${r.seed}): reached ${goal} at step ${k ?? 'none'}, and its replay reaches it at step ${again.step ?? 'none'}`));
    }
    for (const { name, path, range } of bounds) {
      const out = outOfRange(r.first.values[path] ?? [], range);
      if (out) failures.push(failure(r.test, `play.out_of_range: ${r.test} (seed ${r.seed}): ${name} row ${out.row} is ${out.value} at step ${at + out.step}, outside [${range[0]}, ${range[1]}]`));
    }
    const off = links && linkOffGrid(r.first.values[links.rows] ?? [], r.first.values[links.count] ?? [], links.cells);
    if (off) failures.push(failure(r.test, `play.out_of_range: ${r.test} (seed ${r.seed}): links row ${off.row} names cell ${off.cell} at step ${at + off.step}, off the grid's cells 0 to ${links!.cells - 1}`));
  }
  const shownOf = (r: Ran): RunShown => ({
    test: r.test, seed: r.seed, track: r.first.track, outcome: r.outcome, replay: r.replay.track,
    frames: [...r.first.frames, ...r.replay.frames].map((f) => f.sha256), ...(r.seen ? { seen: r.seen } : {}), counted: !r.model,
    goals: Object.fromEntries([...r.holds].flatMap(([g, h]) => (h.step === undefined ? [] : [[g, { from_step: h.from!, step: h.step }]]))),
    ...(r.laps.size ? { laps: Object.fromEntries([...r.laps].map(([g, l]) => [g, { ends: l.ends.map((k) => at + k), best: bestLap(l, r.first.step) ?? null }])) } : {}),
  });
  const shown = {
    runs: ran.filter((r) => !r.heldOut).map(shownOf),
    ...(heldOut ? { held_out: ran.filter((r) => r.heldOut).map((r): HeldOutShown => ({ bot: r.bot, ...shownOf(r) })) } : {}),
  };
  // A refused bot ends the check before any run: nothing was played to reach or miss a goal.
  if (refused) return { outcome: 'failed', testsRun: ran.length, failures: [refused, ...failures], evidence, read: [], mask: null, ...shown, ...together };
  // The soak: one long run of its bot, read every `every` steps against the brief's limits.
  if (input.soak) failures.push(...(await soaked(input, common, play)));
  // Goals, bands and expectations rest on counted runs: never a model bot's.
  const unread: Failure[] = [];
  for (const apart of heldOut?.length ? [false, true] : [false]) {
    const counted = ran.filter((r) => r.heldOut === apart && isCounted(r));
    const run = apart ? 'held-out run' : 'run';
    for (const g of input.goals ?? []) {
      const longest = (rs: Ran[]): string => {
        if (g.hold === undefined) return '';
        const h = rs.map((r) => r.holds.get(g.name)!);
        return `; the longest it held was ${Math.max(0, ...h.map((x) => x.longest))} steps of its hold of ${h[0]?.hold ?? JSON.stringify(g.hold)}`;
      };
      if (g.each) {
        for (const r of counted.filter((x) => !x.reached.has(g.name))) failures.push(failure(r.test, `playtest.goal_missed: ${r.test} (seed ${r.seed}) never reached ${g.name}, which each run must${longest([r])}${missedGates(g.name, [r], gated)}${missedHomes(g.name, [r], homes)}${legAt(r, Infinity)}`));
      } else if (!counted.some((r) => r.reached.has(g.name))) {
        const first = apart ? counted[0] : undefined;
        failures.push(failure(first?.test ?? `goal ${g.name}`, `playtest.goal_missed: ${first ? `${first.test} (seed ${first.seed}) never reached ${g.name}, nor did any other ${run}` : `no ${run} reached ${g.name}`}${longest(counted)}${missedGates(g.name, counted, gated)}${missedHomes(g.name, counted, homes)}`));
      }
    }
    unread.push(...(input.order ?? []).filter((o) => !happened[apart ? 'heldOut' : 'locked'].has(o.name)).map((o) => failure(`order ${o.name}`, `INCONCLUSIVE: ${o.name}: ${o.then} was true in no ${run}, so the rule proves nothing`, false)));
    for (const [b, bot] of input.bots.entries()) {
      const { failed, open } = held(b, bot, counted.filter((r) => r.bot === b), gated, run, input.race?.field);
      failures.push(...failed);
      unread.push(...open);
    }
  }
  const outcome = failures.length ? (failures.every((f) => !f.assertion) ? 'ran_nothing' : 'failed') : unread.length ? 'uncounted' : 'passed';
  const roamer = input.bots.some((b) => 'roamer' in b) ? ran.flatMap((r) => r.roamed?.findings ?? []) : undefined;
  const sight = sightReading(input.bots, ran.filter((r) => !r.heldOut), goals.map((g) => g.name));
  return { outcome, testsRun: ran.length, failures: [...failures, ...unread], evidence, read: [], mask: null, ...shown, ...together, ...sight, ...(roamer ? { roamer } : {}) };
}

/** The soak's failures: its run refused, or playtest.soak at the first window over a limit. */
async function soaked(input: PlaytestInput, common: { span: Span; values: string[] }, play: Play): Promise<Failure[]> {
  const soak = input.soak!;
  const every = soak.every ?? 3_600;
  const name = `the soak of ${kindOf(soak.bot as Bot)}`;
  const bot = lower(soak.bot as Bot);
  let answer: PlayAnswer;
  try {
    answer = await play(input.piece, { ...common, values: [], seed: input.seed, bot, ...partyLegs(bot, input.goals, partyOf(input.play)), span: { steps: soak.steps }, frames: [], soak: { every } });
  } catch (e) {
    return [failure('soak', `refused: ${name}: ${said(e)}`, false)];
  }
  if (answer.trap) return [failure('soak', `playtest.trap: ${name}: ${String(answer.trap['item'])} trapped at step ${String(answer.trap['step'])} (${String(answer.trap['kind'])})`)];
  const why = soakFailure(name, windowsOf(answer, every), soak.limits, onReferenceMac());
  return why ? [failure('soak', why)] : [];
}

const isCounted = (r: Ran): boolean => r.outcome.kind !== 'invalid' && !r.model;
const countedOf = (ran: Ran[], b: number): Ran[] => ran.filter((r) => r.bot === b && isCounted(r));
const bandsOf = (bot: Bot): [string, Band][] => Object.entries(bot.share ?? {});
const reachedIn = (runs: Ran[], goal: string): number => runs.filter((r) => r.reached.has(goal)).length;

const lapBandsOf = (bot: Bot): [string, { best: [number, number]; share: Band }][] => Object.entries(bot.laps ?? {});
const inLapBand = (runs: Ran[], goal: string, [lo, hi]: [number, number]): number =>
  runs.filter((r) => { const l = r.laps.get(goal); const best = l && bestLap(l, r.first.step); return best !== undefined && best >= lo && best <= hi; }).length;

function bestLap(l: Laps, step: number): number | undefined {
  const times = l.ends.map((k, i) => ((k - (i ? l.ends[i - 1]! : 0)) * step) / FLICKS);
  return times.length ? Math.min(...times) : undefined;
}

function undecided(bot: Bot, runs: Ran[], field?: RaceField): boolean {
  if ('model' in bot) return false;
  if (field && readShare(homeIn(runs, field), runs.length, field.share) === 'undecided') return true;
  return bandsOf(bot).some(([goal, band]) => readShare(reachedIn(runs, goal), runs.length, band) === 'undecided')
    || lapBandsOf(bot).some(([goal, l]) => readShare(inLapBand(runs, goal, l.best), runs.length, l.share) === 'undecided');
}

function missedGates(goal: string, runs: Ran[], gated: Map<string, { gates: string[] }>): string {
  const g = gated.get(goal);
  if (!g) return '';
  const each = runs.map((r) => {
    const l = r.laps.get(goal)!;
    const last = l.passed.at(-1);
    const next = g.gates[l.passed.length % g.gates.length]!;
    return `${r.test} (seed ${r.seed}) missed the gate ${next} on lap ${l.ends.length + 1}${last ? `, the last it passed ${last.gate} at step ${last.step}` : ', having passed none'}`;
  });
  return `; ${each.join('; ')}`;
}

type Homes = Map<string, (values: Record<string, unknown[]>, k: number) => Home[]>;

function missedHomes(goal: string, runs: Ran[], homes: Homes): string {
  const away = homes.get(goal);
  if (!away) return '';
  const each = runs.map((r) => {
    const left = away(r.first.values, r.first.steps - 1).map((h) => `unit ${h.unit} lay outside ${h.region}`);
    return `${r.test} (seed ${r.seed}) ended where ${left.join(' and ') || 'every unit lay in its region'}`;
  });
  return `; ${each.join('; ')}`;
}

const homeIn = (runs: Ran[], field: RaceField): number => runs.filter((r) => inField(r.first, field)).length;

function unreadableBand(b: number, bot: Bot, runs: number, field?: RaceField): string | undefined {
  const last = lastLook(runs);
  for (const [goal, band] of [...bandsOf(bot), ...lapBandsOf(bot).map(([g, l]) => [`${g}'s best lap`, l.share] as [string, Band]), ...(field ? [['race.field', field.share] as [string, Band]] : [])]) {
    if (readableAt(band, last)) continue;
    const fewest = fewestRuns(band);
    return `bot ${b} (${kindOf(bot)})'s band [${band[0]}, ${band[1]}] on ${goal} reads inside at no count of the ${last} runs of its last look; ${fewest === undefined ? 'no count of runs could' : `it would take ${fewest} runs`}`;
  }
  return undefined;
}

function held(b: number, bot: Bot, runs: Ran[], gated: Map<string, unknown>, run: string, field?: RaceField): { failed: Failure[]; open: Failure[] } {
  const failed: Failure[] = [];
  const open: Failure[] = [];
  const name = `bot ${b} (${kindOf(bot)})`;
  const at = run === 'run' ? 'at its last look' : 'and the gate plays no more';
  if (field) {
    const k = homeIn(runs, field);
    const n = runs.length;
    const interval = wilson(k, n);
    const each = runs.map((r) => `${r.test} ${fieldRead(r.first, field)}`).join('; ');
    const read = `the field's spread over ${lapsOf(field)} laps lay in [${field.spread[0]}, ${field.spread[1]}] s in ${k} of its ${n} ${run}s, share ${n ? k / n : 0}, interval ${figure(interval[0])} to ${figure(interval[1])}`;
    const reading = readShare(k, n, field.share);
    if (reading === 'outside') failed.push(failure(`bot ${b}`, `race.field: ${name}: ${read}, outside its share [${field.share[0]}, ${field.share[1]}]: ${each}`));
    if (reading === 'undecided') open.push(failure(`bot ${b}`, `INCONCLUSIVE: ${name}: ${read}, crosses the ${crossed(interval, field.share)} of [${field.share[0]}, ${field.share[1]}] ${at}: ${each}`, false));
  }
  for (const [goal, { best, share }] of lapBandsOf(bot)) {
    if (!gated.has(goal)) {
      failed.push(failure(`bot ${b}`, `refused: ${name}'s lap band names ${goal}, which is no goal of gates`, false));
      continue;
    }
    const k = inLapBand(runs, goal, best);
    const n = runs.length;
    const interval = wilson(k, n);
    const read = `the best lap of ${goal} lay in [${best[0]}, ${best[1]}] s in ${k} of its ${n} ${run}s, share ${n ? k / n : 0}, interval ${figure(interval[0])} to ${figure(interval[1])}`;
    const reading = readShare(k, n, share);
    if (reading === 'outside') failed.push(failure(`bot ${b}`, `playtest.band: ${name}: ${read}, outside its lap band's share [${share[0]}, ${share[1]}]`));
    if (reading === 'undecided') open.push(failure(`bot ${b}`, `INCONCLUSIVE: ${name}: ${read}, crosses the ${crossed(interval, share)} of [${share[0]}, ${share[1]}] ${at}`, false));
  }
  for (const [goal, band] of bandsOf(bot)) {
    const k = reachedIn(runs, goal);
    const n = runs.length;
    const interval = wilson(k, n);
    const read = `${goal} reached in ${k} of its ${n} ${run}s, share ${n ? k / n : 0}, interval ${figure(interval[0])} to ${figure(interval[1])}`;
    const reading = readShare(k, n, band);
    if (reading === 'outside') failed.push(failure(`bot ${b}`, `playtest.band: ${name}: ${read}, outside [${band[0]}, ${band[1]}]`));
    if (reading === 'undecided') open.push(failure(`bot ${b}`, `INCONCLUSIVE: ${name}: ${read}, crosses the ${crossed(interval, band)} of [${band[0]}, ${band[1]}] ${at}`, false));
  }
  for (const [goal, want] of Object.entries(bot.expect ?? {})) {
    if (want !== 'miss') continue;
    for (const r of runs.filter((x) => x.reached.has(goal))) failed.push(failure(r.test, `playtest.expect: ${r.test} (seed ${r.seed}) of ${name} reached ${goal} at step ${r.reached.get(goal)}, which it must miss`));
  }
  return { failed, open };
}

function broke(b: Broken, replayed: number | undefined): string {
  const named = Object.entries(b.values).map(([name, value]) => `${name} is ${value}`).join(' and ');
  const what = b.code === 'playtest.always' ? `${b.rule} is false at step ${b.step}, where ${named}` : `${b.rule}'s then is true at step ${b.step}, where ${named}, before its first ever was`;
  return `${what}; its replay breaks it ${replayed === b.step ? `at step ${replayed} too` : replayed === undefined ? 'at no step' : `first at step ${replayed}`}`;
}

function roamerFailures(r: Ran, bot: Bot): Failure[] {
  const { roam, findings, unreproduced } = r.roamed!;
  const run = `${r.test} (seed ${r.seed})`;
  const report = new Set('roamer' in bot ? bot.roamer.report ?? [] : []);
  return findings.flatMap((f) => {
    const out: Failure[] = [];
    const why = unreproduced.get(f);
    if (why) out.push(failure(r.test, `playtest.replay: ${run}: the roamer's ${f.kind} finding at step ${f.step} doesn't reproduce: its track played again without the bot ${why}`));
    if (f.kind === 'fell') out.push(failure(r.test, `playtest.fell: ${run}: the roamer's unit left the level at step ${f.step}, in cell [${f.cell!.join(', ')}], ${roam.params.kill_y} being its kill_y`));
    if (f.kind === 'trap') out.push(failure(r.test, `playtest.trap: ${run}: the roamer's run trapped the piece's logic at step ${f.step}`));
    if (f.kind === 'trapped' && report.has('trapped')) out.push(failure(r.test, `playtest.trapped: ${run}: no roamer round from cell [${f.cell!.join(', ')}], first reached at step ${f.step}, reached another cell`));
    if (f.kind === 'unreached' && report.has('unreached')) out.push(failure(r.test, `playtest.unreached: ${run}: navigation nodes ${f.nodes!.join(', ')} lie in no cell the roamer archived`));
    return out;
  });
}

function legAt(r: Ran, k: number): string {
  const leg = (r.first.legs ?? []).filter((l) => l.step <= k).at(-1);
  return leg ? `; the walker was on its leg ${leg.leg}${leg.drive === undefined ? '' : `, the drive of ${leg.drive}`}` : '';
}

/** What a run's outcome says, or nothing when it reached its goals or ended. */
function told(r: Ran, gated: Map<string, unknown>, party?: Party): string | undefined {
  const o = r.outcome;
  const run = `${r.test} (seed ${r.seed})`;
  switch (o.kind) {
    case 'stuck': {
      const value = JSON.stringify(measured(r.first, o.measure, party)[o.from_step - startOf(r.first)]);
      const own = party ? `; units.self (${party.self}) is ${rowAt(party.self, r.first.values, o.step - startOf(r.first))} there` : '';
      const frame = r.replay.frames.find((f) => f.step === o.step)?.sha256 ?? 'not kept';
      const gates = [...gated.keys()].map((g) => {
        const last = r.laps.get(g)!.passed.filter((p) => startOf(r.first) + p.step <= o.step).at(-1);
        return `; on ${g} the last gate it passed was ${last ? `${last.gate}, at step ${startOf(r.first) + last.step}` : 'none'}`;
      }).join('');
      return `playtest.stuck: ${run}: ${o.measure} last moved at step ${o.from_step}, to ${value}, and was found stuck at step ${o.step}; its frame there is ${frame}${own}${gates}${legAt(r, o.step)}`;
    }
    case 'trap': {
      const read = Array.isArray(o.trap['inputs']) ? (o.trap['inputs'] as unknown[]).map((e) => JSON.stringify(e)).join(', ') : '';
      return `playtest.trap: ${run}: ${String(o.trap['item'])} trapped at step ${o.step} (${String(o.trap['kind'])}), reading ${read || 'no entry'}`;
    }
    case 'self':
      return noUnit(run, party!, o);
    case 'over_budget':
      return `playtest.over_budget: ${run}: ${o.item}'s step ${o.step} took ${o.fuel} fuel, past its ceiling of ${o.ceiling}`;
    case 'invalid':
      return `invalid: ${run}: ${o.why}, so the run counts toward nothing`;
    default:
      return undefined;
  }
}
