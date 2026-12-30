// The playtest's shapes (canvas primitives: Check input: playtest; Check input: extension reads).
import type { Home, PlayIface } from './iface.ts';

/** A policy: data, like a tour. Keys set controls at their times; each pick sets its control every `every` seconds to a value drawn by hash(the run's seed, the control, the step). A value may name a play interface's action on that control (#555). */
export interface Policy { keys?: Record<string, [number, number | string | Stick][]>; pick?: Record<string, { from: (number | string)[]; every?: number }> }
export interface Stick { stick: 'left' | 'right'; x: number; y: number }
/** A logic bot: a logic item the replica adds to its own copy of the piece; each `plays` array holds a value and a serial. */
export type LogicBot = { program: string; reads?: string[]; plays: Record<string, string>; budget?: { fuel?: number } } | { policy: string };
/**
 * The first-party bots that play a play interface's grid (#555): the legal bot, seeded or greedy on `legal.score`;
 * the explorer; and the descender, which takes `action` at the nearest exit. Each acts at most once every `every` steps.
 */
export type WalkerLeg = string | { drive: { body: string; line: string; until: string } };
export interface PartyLegs { to: WalkerLeg[]; units: number[] }
export type FirstParty = { legal: { pick?: 'seeded' | 'greedy'; every?: number } } | { explorer: { every?: number } } | { descender: { action: string; every?: number } } | { jumper: { to: string[]; switches?: number; every?: number; skill?: { jitter?: number }; near?: number; wait?: number; budget?: { copies?: number } } } | { walker: { to: WalkerLeg[]; switches?: number; every?: number; max_turn?: number; skill?: { jitter?: number } } } | { roamer: RoamerParams } | { fighter: FighterParams } | { driver: { line: string; look_ahead?: number; grip_use?: number; wander?: number } } | { pilot: { line: string; look_ahead?: number; turn_use?: number; wander?: number } } | { playmaker: { side: number; reaction?: number; pass_error?: number; shot_range?: number; max_turn?: number } };
export interface FighterParams { to: string[]; reaction?: number; error?: number; max_turn?: number; fire_cone?: number; cadence?: number; fov?: number; range?: number }
export interface RoamerParams {
  cell_m: number;
  band_m: number;
  track?: string[];
  round_steps?: number;
  trap_rounds?: number;
  kill_y: number;
  bounds: { min: [number, number, number]; max: [number, number, number] };
  report?: ('trapped' | 'unreached')[];
}
/** A model bot (#1048): a model reached through the plug-in's source picks a listed row every `every` steps (15 or more), within its budget. */
export type ModelBot = { model: { provider: string; every?: number; sees?: 'values' | 'frame'; budget?: { calls?: number; tokens?: number } } };
export interface SeenFrame { step: number; sha256: string; size: [number, number]; machine: Record<string, unknown> }
/** What a replica's play runs: a policy, a logic bot or a first-party bot. */
export type Lowered = { policy: Policy } | { logic: LogicBot } | FirstParty | ModelBot | LocalBots;
export type LocalBots = { local: Bot[] };
/**
 * A bot as the check's input names it, `by: "agent"` when the working agent wrote it rather than the brief or
 * definition; `share` holds the share of its runs that reach each goal it names inside a band, and `expect: miss` a
 * goal none of its runs may reach.
 */
export type Bot = Lowered & { by?: 'agent'; share?: Record<string, [number, number]>; expect?: Record<string, 'miss'>; laps?: Record<string, { best: [number, number]; share: [number, number] }> };

export interface Goal { name: string; when: string | { region: string; unit?: number } | { every: Home[] } | { gates: string[]; laps?: number; unit?: number }; hold?: Span; each?: boolean }
export interface Always { name: string; when: string }
export interface Order { name: string; first: string; then: string }
/** Seconds, or a count of the piece's steps. */
export type Span = number | { steps: number };
export interface ClockScript { start: number; rate?: number; offset?: number; jumps?: { at: number; by: number }[] }
export interface Subject { export: Record<string, unknown>; page?: string }

/** Check input: playtest, as the spec's `play` holds it. */
export interface PlaytestInput {
  piece: string;
  build?: string;
  subject?: Subject;
  bots: Bot[];
  runs?: number;
  held_out?: number;
  seed: number;
  span?: Span;
  stuck?: { measure: string; by?: number; within?: Span };
  goals?: Goal[];
  always?: Always[];
  order?: Order[];
  frames?: { every?: number };
  piece_seed?: 'own' | 'run';
  clock?: ClockScript;
  /** #1047: a save of the piece, by its asset ID: each run starts at its step, once logic.layout has checked it against the piece. */
  from?: { save: string };
  /** The play interface `game.play@1`, locked in the brief. */
  play?: PlayIface;
  /** #1048: one long run of a bot as `bots` spells one, read every `every` steps against the brief's limits. */
  soak?: { bot: Bot; steps: number; every?: number; limits: { memory?: number; save?: number; step?: number } };
  live?: { answers?: Recorded[]; endpoint?: string };
  race?: { field: RaceField };
}
export interface RaceField { laps?: number; spread: [number, number]; share: [number, number] }
export interface RacedCar { body: string; off: { step: number; by: number; most: number } | null; ram: { step: number; car: string } | null; laps: number[] }

/** What `deep.canvas.play` answers (Check input: extension reads). */
export interface PlayAnswer {
  steps: number;
  /** One step's length, in flicks. */
  step: number;
  track: string;
  entries: Record<string, unknown>[];
  values: Record<string, unknown[]>;
  trap: Record<string, unknown> | null;
  bot_trap: Record<string, unknown> | null;
  step_times: number[];
  fuel: Record<string, number[]>;
  ceilings: Record<string, number>;
  checkpoints: { step: number; hash: string }[];
  final: string;
  frames: { step: number; sha256: string }[];
  seen?: SeenFrame[];
  /** #1048: a soak's logic memories, the bytes of their pages holding a nonzero byte, at each window's last step. */
  memory?: { step: number; bytes: number }[];
  /** #556: each array the run asked `changes` for, at step 0 and at each step it differs from the step before. */
  changes?: Record<string, { step: number; value: unknown }[]>;
  access?: unknown;
  roamer?: { nodes: [number, number, number][] } | null;
  live?: StandInCall[] | null;
  copies?: { from: number; to: number; step: number; copies: number }[];
  legs?: { step: number; leg: number; drive?: string }[];
  race?: RacedCar[];
}
export interface Recorded { template: string; prompt: string; sha256: string }
export type Live = { refuse: true } | { answers: Recorded[]; endpoint?: string };
export interface StandInCall { step: number; request: number; template: string; prompt: string; state: 'ready' | 'refused'; sha256: string | null }
/** `deep.canvas.play`'s run. */
export interface PlayRun {
  seed: number; piece_seed?: 'own' | 'run'; clock?: ClockScript; span?: Span; bot?: Lowered; track?: Record<string, unknown>[]; values: string[]; frames: number[]; play?: PlayIface; subject?: Subject;
  /** #1047: the save the play starts from, the input's: its first checkpoint is then the save's step, and what it records for each step starts there. */
  from?: { save: string };
  /** #556: array paths recorded only at step 0 and at the steps they change, so a grid isn't copied at every step. */
  changes?: string[];
  /** #1048: the run's track played once and, at each step, each test's entries put in a throwaway copy (rules.legal, logic.edges). */
  probe?: { at: { step: number; tests: ({ row: number[] } | { entries: { control: string; value: unknown }[] })[] }[]; settle?: number; ranges?: Record<string, [number, number]> };
  /** #1048: a soak's readings every `every` steps. */
  soak?: { every: number };
  /** #1048: a model bot's replies so far, `[step, action, a, b]`, each played when the piece lists it at that step. */
  rows?: number[][];
  sees?: number[];
  roam?: { from: number; round: number; toward?: number[] };
  party?: PartyLegs;
  access?: Record<string, unknown>;
  live?: Live;
  seeds?: number[];
}
export type Play = (piece: string, run: PlayRun) => Promise<PlayAnswer>;

export type Outcome =
  | { kind: 'reached'; step: number }
  | { kind: 'ended'; step: number }
  | { kind: 'stuck'; step: number; from_step: number; measure: string }
  | { kind: 'trap'; step: number; trap: Record<string, unknown> }
  | { kind: 'self'; step: number; value: number }
  | { kind: 'over_budget'; step: number; item: string; fuel: number; ceiling: number }
  | { kind: 'invalid'; step: number; why: string };
