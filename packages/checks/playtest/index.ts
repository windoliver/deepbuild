// deepbuild/playtest (#184): the check that requires live play, a first-party plug-in, so the canvas core and its
// modules know nothing of it. It registers kind `playtest` through deep.registerCheck: bots, a scripted input policy
// or a logic program, play seeded runs of the piece itself headless in replicas through deep.canvas.play; a run that
// gets stuck, misses a goal, traps or passes its step ceiling fails; and every run's track replays exactly. Its input,
// the spec's `play`, comes from the brief or definition, so the working agent can't change it or pick a lucky seed.
import type { CheckResult } from '@deepbuild/conformance';
import { runAccess, type AccessInput } from './access.ts';
import { runAgree, unlockedPlay, type AgreeInput } from './agree.ts';
import type { Code } from './codes.ts';
import { runFeel, type FeelInput } from './feel.ts';
import { lockRefusal, lockedSide, type PlayIface } from './iface.ts';
import { runFallback, runRecorded } from './live.ts';
import { runEdges, type EdgesInput } from './edges.ts';
import { runLegal, type LegalInput } from './legal.ts';
import { tokensOf, type Ask } from './model.ts';
import { runReach, type ReachInput } from './reach.ts';
import { ended, failure, runPlaytest } from './run.ts';
import { runShell, type ShellInput, type ShellPlay } from './shell.ts';
import type { Play, PlaytestInput } from './types.ts';
import { PARAMS } from './params.ts';

/** The plug-in's model source (#1048): a model bot's asks go through the hub as calls of it. */
export const MODEL_SOURCE = 'ext.playtest.model';

/**
 * The play interface `game.play@1` as the brief locks it (#555), before anything is generated: the interface as
 * locked, a copy no later change to the brief's own object reaches, or an Error naming why it's refused, such as a
 * name carrying a unit the canvas doesn't name.
 */
export function lockPlay(play: PlayIface): PlayIface {
  const why = lockRefusal(play);
  if (why) throw Error(`the play interface can't be locked: ${why}`);
  const locked = JSON.parse(JSON.stringify(play)) as PlayIface;
  return locked.side ? { ...locked, side: lockedSide(locked.side) } : locked;
}

/**
 * The check's source for the verdict: `own` when every bot is the working agent's (`by: "agent"`), so a pass binds
 * only its own checks and leaves the requirement INCONCLUSIVE with one ask; else the definition's.
 */
export function playtestSource(input: PlaytestInput): 'own' | 'definition' {
  return input.bots.length > 0 && input.bots.every((b) => b.by === 'agent') ? 'own' : 'definition';
}

interface Spec { play?: PlaytestInput; legal?: LegalInput; edges?: EdgesInput; reach?: ReachInput; feel?: FeelInput; agree?: AgreeInput; brief?: { agree?: AgreeInput; play?: PlaytestInput } }
interface Deep {
  registerCheck(type: string, runner: (spec: Spec, ctx: { held_out?: number }) => Promise<CheckResult>, options: { codes: Code[]; params?: object }): void;
  canvas: { play: Play; replicas?: (want: number) => Promise<{ at_once: number; why: string }> };
  source: { ask(name: string, request: { provider: string; prompt: string; frame?: string }): Promise<{ status: number | null; body: string }> };
}

const PLAYTEST_CODES: Code[] = ['playtest.not_live', 'playtest.stuck', 'playtest.goal_missed', 'playtest.trap', 'playtest.over_budget', 'playtest.replay', 'playtest.band', 'playtest.expect', 'playtest.always', 'playtest.order', 'playtest.soak', 'playtest.fell', 'playtest.trapped', 'playtest.unreached', 'play.missing', 'play.self', 'play.out_of_range', 'race.on_course', 'race.ram', 'race.field'];

const nothing = (kind: string, what: string): CheckResult => ({ outcome: 'ran_nothing', testsRun: 0, failures: [{ test: kind, file: '', line: 0, stack: null, assertion: false, message: what }], evidence: [], read: [], mask: null });

export default function register(deep: Deep): void {
  const play: Play = (piece, run) => deep.canvas.play(piece, run);
  // A model's reply is the answer's body; no answer is no reply, which sends no entry.
  const ask: Ask = async (provider, prompt, frame) => {
    const answer = await deep.source.ask(MODEL_SOURCE, { provider, prompt, ...(frame ? { frame } : {}) });
    return answer.status === 200 ? { text: answer.body, tokens: tokensOf(answer.body) } : { text: '' };
  };
  deep.registerCheck('playtest', async (spec, ctx) => {
    if (!spec.play) return nothing('playtest', 'the check gives no playtest input in its spec\'s play');
    const unlocked = unlockedPlay(spec.play, spec.brief?.play);
    if (unlocked) return ended([failure('playtest', unlocked, false)]);
    return runPlaytest(spec.play, play, ask, undefined, ctx.held_out, deep.canvas.replicas?.bind(deep.canvas));
  }, { codes: PLAYTEST_CODES, params: PARAMS });
  deep.registerCheck('live.fallback', async (spec) => {
    if (!spec.play) return nothing('live.fallback', 'the check gives no playtest input in its spec\'s play');
    return runFallback(spec.play, play, ask);
  }, { codes: PLAYTEST_CODES, params: PARAMS });
  deep.registerCheck('live.recorded', async (spec) => {
    if (!spec.play) return nothing('live.recorded', 'the check gives no playtest input in its spec\'s play');
    return runRecorded(spec.play, play, ask);
  }, { codes: PLAYTEST_CODES, params: PARAMS });
  // #1048: rules.legal reads the runs of the playtest it names, whose input its spec's play gives.
  deep.registerCheck('rules.legal', async (spec) => {
    if (!spec.legal) return nothing('rules.legal', 'the check gives no rules.legal input in its spec\'s legal');
    if (!spec.play) return { ...nothing('rules.legal', `BLOCKED: the playtest ${spec.legal.playtest} it names is unrun: its spec gives no playtest input in play`), outcome: 'missing' };
    return runLegal(spec.legal, spec.play, play);
  }, { codes: ['rules.listed_refused', 'rules.unlisted_taken', 'play.missing'] });
  // #1048: logic.edges puts each listed control's edge values from the states the named playtest's runs pass through.
  deep.registerCheck('logic.edges', async (spec) => {
    if (!spec.edges) return nothing('logic.edges', 'the check gives no logic.edges input in its spec\'s edges');
    if (!spec.play) return { ...nothing('logic.edges', `BLOCKED: the playtest ${spec.edges.playtest} it names is unrun: its spec gives no playtest input in play`), outcome: 'missing' };
    return runEdges(spec.edges, spec.play, play);
  }, { codes: ['logic.trap', 'logic.non_finite', 'play.missing', 'play.out_of_range'] });
  // #851: shell.journeys plays a game shell's journeys with each device and at each size, and judges their rows.
  deep.registerCheck('shell.journeys', async (spec) => {
    // Its input is the spec's play, as a playtest's is.
    const input = spec.play as unknown as ShellInput | undefined;
    if (!input) return nothing('shell.journeys', 'the check gives no shell journeys input in its spec\'s play');
    return runShell(input, (piece, run) => deep.canvas.play(piece, run as never) as unknown as ReturnType<ShellPlay>);
  }, { codes: ['shell.reads', 'shell.screen', 'shell.control', 'shell.setting', 'shell.done', 'shell.profile', 'shell.replay', 'shell.unlock', 'shell.carry', 'shell.pause', 'shell.credits', 'shell.device', 'shell.back', 'shell.focus', 'prompt.agree', 'ui.layout', 'ui.modal_depth', 'ui.focus_trap', 'wired'] });
  // #556: grid.reach searches every floor the named playtest's runs generated, or checks their flow field.
  deep.registerCheck('grid.reach', async (spec) => {
    if (!spec.reach) return nothing('grid.reach', 'the check gives no grid.reach input in its spec\'s reach');
    if (!spec.play) return { ...nothing('grid.reach', `BLOCKED: the playtest ${spec.reach.playtest} it names is unrun: its spec gives no playtest input in play`), outcome: 'missing' };
    return runReach(spec.reach, spec.play, play);
  }, { codes: ['grid.unreached', 'grid.skipped', 'grid.same', 'grid.flow', 'play.missing'] });
  deep.registerCheck('side.feel', async (spec) => {
    if (!spec.feel) return nothing('side.feel', 'the check gives no side.feel input in its spec\'s feel');
    if (!spec.play) return { ...nothing('side.feel', `BLOCKED: the playtest ${spec.feel.playtest} it names is unrun: its spec gives no playtest input in play`), outcome: 'missing' };
    return runFeel(spec.play, play);
  }, { codes: ['side.feel', 'play.missing', 'play.self'] });
  deep.registerCheck('controls.agree', async (spec) => {
    if (!spec.agree) return nothing('controls.agree', 'the check gives no controls.agree input in its spec\'s agree');
    if (!spec.play) return { ...nothing('controls.agree', `BLOCKED: the playtest ${spec.agree.playtest} it names is unrun: its spec gives no playtest input in play`), outcome: 'missing' };
    return runAgree(spec.agree, spec.brief?.agree, spec.play, play);
  }, { codes: ['controls.inert', 'controls.axis', 'controls.sign', 'controls.rate', 'play.missing', 'play.self'] });
  deep.registerCheck('access.game', async (spec) => {
    if (!spec.play) return nothing('access.game', 'the check gives no access.game input in its spec\'s play');
    return runAccess(spec.play as AccessInput, play);
  }, { codes: ['access.rebind', 'access.hold', 'access.caption', 'access.text', 'access.color', 'access.motion', 'play.missing'] });
}
