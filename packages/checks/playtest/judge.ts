// A run's outcome from what its play recorded (Check input: playtest), never from a frame: reached once it reaches
// every goal; ended when its span runs out with no failure; stuck from the step its measure last moved, once it moved
// less than `by` over `within` steps before reaching every goal; a trap in the piece's logic; over budget at the
// first step whose fuel passed its class's ceiling; invalid when its bot trapped. The earliest failure decides. And
// the replay's comparison: the first checkpoint whose full-state hash differs. A goal is a test of a step's values:
// an array path true when nonzero, or an expression over the play interface's names (iface.ts).
import { rowAt, unitAt, type Party, type RuleTest } from './iface.ts';
import type { Outcome, PlayAnswer, Span } from './types.ts';

export const FLICKS = 705_600_000;

/** A goal compiled: its name, whether a play's values reach it at step k, and its hold (#4277). */
export interface Judged { name: string; at: (values: Record<string, unknown[]>, k: number) => boolean; hold?: Span }

export const holdSteps = (hold: Span | undefined, step: number): number =>
  hold === undefined ? 1 : typeof hold === 'number' ? Math.ceil(Math.round(((hold * FLICKS) / step) * 1e6) / 1e6) : hold.steps;

export interface Held { hold: number; longest: number; from?: number; step?: number }

/** How far a measure moved between two of its values: a number's difference, a position's straight-line distance. */
export function moved(a: unknown, b: unknown): number {
  const xs = (v: unknown): number[] => (Array.isArray(v) ? v.flat(Infinity).map(Number) : [Number(v)]);
  const [p, q] = [xs(a), xs(b)];
  return Math.sqrt(p.reduce((s, x, i) => s + (x - (q[i] ?? 0)) ** 2, 0));
}

/** The step a play starts at, its first checkpoint's: 0, or (#1047) the step of the save it starts from. What it recorded for each step is listed from there. */
export const startOf = (play: PlayAnswer): number => play.checkpoints[0]?.step ?? 0;

/** Each goal in a play (#4277): reached at the first step its test has been true for its hold, counted from the play's first step. */
export function goalsHeld(play: PlayAnswer, goals: Judged[]): Map<string, Held> {
  const at = startOf(play);
  return new Map(goals.map((g) => {
    const hold = holdSteps(g.hold, play.step);
    let run = 0;
    let longest = 0;
    for (let k = 0; k < play.steps; k++) {
      run = g.at(play.values, k) ? run + 1 : 0;
      longest = Math.max(longest, run);
      if (run >= hold) return [g.name, { hold, longest, from: at + k - hold + 1, step: at + k }];
    }
    return [g.name, { hold, longest }];
  }));
}

export const goalSteps = (play: PlayAnswer, goals: Judged[]): Map<string, number | undefined> =>
  new Map([...goalsHeld(play, goals)].map(([name, h]) => [name, h.step]));

export function lostSelf(play: PlayAnswer, party: Party | undefined): { step: number; value: number } | undefined {
  if (!party) return undefined;
  for (let k = 0; k < play.steps; k++) {
    const value = rowAt(party.self, play.values, k);
    const alive = party.alive === undefined ? undefined : play.values[party.alive]?.[k];
    const own = Array.isArray(alive) ? alive[value] : alive;
    if (!unitAt(play.values[party.pos]?.[k], value) || (own !== undefined && Number(own) === 0)) return { step: startOf(play) + k, value };
  }
  return undefined;
}

export const noUnit = (run: string, party: Party, { step, value }: { step: number; value: number }): string =>
  `play.self: ${run}: units.self (${party.self}) is ${value} at step ${step}, which names no unit that is alive`;

export function measured(play: PlayAnswer, measure: string, party?: Party): unknown[] {
  const list = play.values[measure] ?? [];
  return party?.pos === measure ? list.map((units, k) => unitAt(units, rowAt(party.self, play.values, k))) : list;
}

/**
 * A run's outcome, with the step it happened. `within` counts steps; with `active` (#1048, a model bot's run), only the
 * steps it says the bot was acting in count toward it, so steps in which the bot sent nothing never end a run stuck.
 */
export function outcomeOf(play: PlayAnswer, goals: Judged[], stuck: { measure: string; by: number; within: number } | undefined, active?: (k: number) => boolean, party?: Party): Outcome {
  if (play.bot_trap) return { kind: 'invalid', step: Number(play.bot_trap['step'] ?? 0), why: `its bot trapped at its step ${String(play.bot_trap['step'])} (${String(play.bot_trap['kind'])})` };
  const at = startOf(play);
  const held = goalsHeld(play, goals);
  const reached = [...held.values()].map((h) => h.step);
  const holding = (k: number): boolean => goals.some((g) => { const s = held.get(g.name)!.step; return (s === undefined || at + k < s) && g.at(play.values, k); });
  const done = goals.length && reached.every((k) => k !== undefined) ? Math.max(...(reached as number[])) : undefined;
  const failures: Outcome[] = [];
  if (play.trap) failures.push({ kind: 'trap', step: Number(play.trap['step']), trap: play.trap });
  const lost = lostSelf(play, party);
  if (lost) failures.push({ kind: 'self', ...lost });
  for (const [item, list] of Object.entries(play.fuel)) {
    const ceiling = play.ceilings[item] ?? Infinity;
    const k = list.findIndex((f) => f > ceiling);
    if (k >= 0) failures.push({ kind: 'over_budget', step: at + k, item, fuel: list[k]!, ceiling });
  }
  if (stuck) {
    const list = measured(play, stuck.measure, party);
    const until = Math.min(done === undefined ? Infinity : done - at, list.length);
    let anchor = 0;
    let still = 0;
    for (let k = 1; k < until; k++) {
      if (moved(list[k], list[anchor]) >= stuck.by) {
        anchor = k;
        still = 0;
      } else if ((still += (!active || active(k)) && !holding(k) ? 1 : 0) >= stuck.within) {
        failures.push({ kind: 'stuck', step: at + k, from_step: at + anchor, measure: stuck.measure });
        break;
      }
    }
  }
  const first = failures.sort((a, b) => a.step - b.step)[0];
  if (first) return first;
  return done !== undefined ? { kind: 'reached', step: done } : { kind: 'ended', step: at + play.steps };
}

export interface Rules { always: { name: string; when: RuleTest }[]; order: { name: string; first: RuleTest; then: RuleTest }[] }
export interface Broken { code: 'playtest.always' | 'playtest.order'; rule: string; step: number; values: Record<string, number> }

export function rulesRead(play: PlayAnswer, rules: Rules, only?: number[]): { broken: Broken[]; happened: Set<string> } {
  const start = startOf(play);
  const steps = only?.length ?? play.steps;
  const broken: Broken[] = [];
  const happened = new Set<string>();
  for (const { name, when } of rules.always) {
    const held = when.over(play.values);
    for (let i = 0; i < steps; i++) {
      const k = only?.[i] ?? i;
      if (held.at(k)) continue;
      broken.push({ code: 'playtest.always', rule: name, step: start + k, values: held.named(k) });
      break;
    }
  }
  for (const { name, first, then } of rules.order) {
    const [before, after] = [first.over(play.values), then.over(play.values)];
    let earlier = false;
    for (let i = 0; i < steps; i++) {
      const k = only?.[i] ?? i;
      earlier ||= before.at(k);
      if (!after.at(k)) continue;
      happened.add(name);
      if (!earlier) broken.push({ code: 'playtest.order', rule: name, step: start + k, values: { ...before.named(k), ...after.named(k) } });
      break;
    }
  }
  return { broken, happened };
}

/** The first checkpoint step whose full-state hash differs between a run and its replay, or undefined when none does. */
export function firstDiffering(run: PlayAnswer, replay: PlayAnswer): number | undefined {
  const theirs = new Map(replay.checkpoints.map((c) => [c.step, c.hash]));
  const steps = [...new Set([...run.checkpoints, ...replay.checkpoints].map((c) => c.step))].sort((a, b) => a - b);
  const ours = new Map(run.checkpoints.map((c) => [c.step, c.hash]));
  const k = steps.find((s) => ours.get(s) !== theirs.get(s));
  if (k !== undefined) return k;
  return run.final !== replay.final ? startOf(run) + Math.min(run.steps, replay.steps) : undefined;
}
