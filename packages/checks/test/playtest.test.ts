// The playtest plug-in's kit (#184), run as the local preflight runs it: the clean maze passes on real replicas
// (deep-drive's play mode), each planted twin fails with its code, and each planted runner that drops one rule is
// caught by the kit. Plays are remembered by their call, so a planted runner replays the reference's plays.
import { spawn, spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { runKit } from '@deepbuild/conformance';
import register from '../playtest/index.ts';
import { refusal, unitsFor } from '../playtest/bots.ts';
import { pieces, playtestKit, reachKit, reachPieces } from '../playtest/kit.ts';
import { goalTest, outOfRange, ruleTest } from '../playtest/iface.ts';
import { outcomeOf, rulesRead } from '../playtest/judge.ts';
import { windowsOf } from '../playtest/soak.ts';
import type { Play, PlayAnswer, PlaytestInput } from '../playtest/types.ts';

const REPO = join(import.meta.dirname, '..', '..', '..');
const out = mkdtempSync(join(tmpdir(), 'deep-playtest-kit-'));
const started: { kill(): void }[] = [];
afterAll(() => {
  for (const c of started) c.kill();
  rmSync(out, { recursive: true, force: true });
});

/** deep-drive renders the replica on macOS only (crates/deep-replica/src/deep_drive.rs): elsewhere a play is unrun. */
function needsMac(): void {
  if (process.platform !== 'darwin') expect.fail(`BLOCKED: deep-drive renders the replica on macOS only; this is ${process.platform}; this is not a pass`);
}

/** One deep-drive process per plant, its plays one at a time; a play still waiting when the process exits fails. */
function drive(plant: string | null): (line: Record<string, unknown>) => Promise<Record<string, unknown>> {
  const env = { ...process.env, ...(plant ? { DEEP_DRIVE_PLANT: plant } : {}) };
  const child = spawn(join(REPO, 'target', 'debug', 'deep-drive'), ['--out', join(out, plant ?? 'clean')], { env, stdio: ['pipe', 'pipe', 'inherit'] });
  started.push(child);
  let buffer = '';
  let exited: Error | null = null;
  const waiting: { done(v: Record<string, unknown>): void; fail(e: Error): void }[] = [];
  child.stdout.setEncoding('utf8').on('data', (d: string) => {
    buffer += d;
    for (let at = buffer.indexOf('\n'); at >= 0; at = buffer.indexOf('\n')) {
      const line = buffer.slice(0, at);
      buffer = buffer.slice(at + 1);
      waiting.shift()?.done(JSON.parse(line) as Record<string, unknown>);
    }
  });
  child.on('exit', (code, signal) => {
    exited = Error(`deep-drive${plant ? ` (${plant})` : ''} exited ${signal ?? code} before replying`);
    for (const w of waiting.splice(0)) w.fail(exited);
  });
  const reply = (send?: string) => new Promise<Record<string, unknown>>((done, fail) => {
    if (exited) return fail(exited);
    waiting.push({ done, fail });
    if (send) child.stdin.write(send);
  });
  let chain: Promise<unknown> = reply();
  return (line) => {
    const next = chain.then(() => reply(`${JSON.stringify(line)}\n`));
    chain = next;
    return next;
  };
}

function replicas(mazes: Record<string, object>): (plant: string | null) => Play {
  needsMac();
  const built = spawnSync('cargo', ['build', '--locked', '-p', 'deep-replica', '--bin', 'deep-drive', '--features', 'env-plants'], { cwd: REPO, stdio: 'inherit' });
  expect(built.status, 'deep-drive builds').toBe(0);
  const drives = new Map<string, ReturnType<typeof drive>>();
  const seen = new Map<string, Promise<PlayAnswer>>();
  return (plant) => async (piece, run) => {
    const key = JSON.stringify([plant, piece, run]);
    if (!seen.has(key)) {
      if (!drives.has(plant ?? '')) drives.set(plant ?? '', drive(plant));
      seen.set(key, drives.get(plant ?? '')!({ call: 'play', ...mazes[piece.slice(0, piece.lastIndexOf('@'))], ...run }).then((r) => {
        if (r['ok'] !== true) throw Error(JSON.stringify(r['error']));
        return r as unknown as PlayAnswer;
      }));
    }
    return seen.get(key)!;
  };
}

const play = (o: Partial<PlayAnswer>): PlayAnswer => ({
  steps: 10, step: 1, track: '', entries: [], values: {}, trap: null, bot_trap: null, step_times: [], fuel: {}, ceilings: {}, checkpoints: [], final: '', frames: [], ...o,
});

describe('the playtest kit', () => {
  it('judges a run from what it recorded: the earliest failure decides, a bot\'s trap makes it invalid', () => {
    const at = (cells: number[][]) => play({ values: { pos: cells, won: cells.map(() => [0]) } });
    expect(outcomeOf(at([[0, 0], [1, 0], [1, 0], [1, 0], [1, 0], [2, 0]]), [], { measure: 'pos', by: 1, within: 3 })).toMatchObject({ kind: 'stuck', from_step: 1, step: 4 });
    expect(outcomeOf(play({ fuel: { maze: [1, 9, 9] }, ceilings: { maze: 5 }, trap: { step: 2 } }), [], undefined)).toMatchObject({ kind: 'over_budget', step: 1, fuel: 9, ceiling: 5 });
    expect(outcomeOf(play({ trap: { step: 2 }, bot_trap: { step: 5 } }), [], undefined).kind).toBe('invalid');
  });

  // #1047: a run from a save lists what it recorded from the save's step, which its first checkpoint names.
  it('measures the unit self names, so a unit that drifts never hides a controlled one that stands still', () => {
    const values = { pos: Array.from({ length: 6 }, (_, k) => [[0, 0], [k, 0]]), me: [1, 1, 0, 0, 0, 0] };
    const judged = (party?: { self: string; pos: string }): unknown => outcomeOf(play({ values, steps: 6 }), [], { measure: 'pos', by: 1, within: 3 }, undefined, party);
    expect(judged({ self: 'me', pos: 'pos' })).toMatchObject({ kind: 'stuck', from_step: 2, step: 5 });
    expect(judged()).toMatchObject({ kind: 'ended' });
  });

  it('gives each leg of to the unit whose every region it leads to, in the goal\'s order', () => {
    const party = { self: 'me', pos: 'pos' };
    const goals = [{ name: 'home', when: { every: [{ region: 'red', unit: 0 }, { region: 'blue', unit: 2 }] } }];
    const legs = (to: string[]): unknown => unitsFor({ jumper: { to } }, goals, party);
    expect(legs(['bridge', 'blue', 'gate', 'red'])).toEqual({ jumper: { to: ['gate', 'red', 'bridge', 'blue'], units: [0, 0, 2, 2] } });
    expect(legs(['red', 'camp'])).toEqual({ jumper: { to: ['red', 'blue', 'camp'], units: [0, 2, 2] } });
    expect(unitsFor({ jumper: { to: ['red'] } }, goals, undefined)).toEqual({ jumper: { to: ['red'] } });
  });

  it('judges a run from a save by the piece\'s own steps', () => {
    const saved = { steps: 6, values: { pos: [[0, 0], [1, 0], [1, 0], [1, 0], [1, 0], [2, 0]] }, checkpoints: [{ step: 1800, hash: '' }] };
    const stuck = { measure: 'pos', by: 1, within: 3 };
    expect(outcomeOf(play(saved), [], stuck)).toMatchObject({ kind: 'stuck', from_step: 1801, step: 1804 });
    expect(outcomeOf(play({ ...saved, trap: { step: 1802 } }), [], stuck)).toMatchObject({ kind: 'trap', step: 1802 });
    expect(outcomeOf(play({ ...saved, fuel: { maze: [1, 9, 9] }, ceilings: { maze: 5 } }), [], undefined)).toMatchObject({ kind: 'over_budget', step: 1801 });
    expect(outcomeOf(play(saved), [{ name: 'far', at: (values, k) => (values['pos']?.[k] as number[])[0] === 2 }], undefined)).toEqual({ kind: 'reached', step: 1805 });
    expect(outcomeOf(play(saved), [], undefined)).toEqual({ kind: 'ended', step: 1806 });
    const soak = play({ ...saved, step_times: [1e6, 2e6, 3e6, 9e6, 5e6, 6e6], memory: [{ step: 1802, bytes: 65_536 }, { step: 1805, bytes: 131_072 }] });
    expect(windowsOf(soak, 3)).toEqual([{ window: 1, from: 1800, to: 1802, memory: 65_536, p99_ms: 3 }, { window: 2, from: 1803, to: 1805, memory: 131_072, p99_ms: 9 }]);
  });

  it('never passes a non-finite value or expression: out of range, no goal reached, an always rule broken, an order rule\'s first unmet', () => {
    const reads = { values: { score: 'g.score', denom: 'g.denom', hp: 'g.hp', won: 'g.won' } };
    expect(outOfRange([NaN], [0, 100])).toEqual({ step: 0, row: 0, value: NaN });
    expect(outOfRange([[50, NaN]], [0, 100])).toEqual({ step: 0, row: 1, value: NaN });
    expect(outOfRange([[50], [null]], [0, 100])).toEqual({ step: 1, row: 0, value: NaN });
    expect(outOfRange([[50, -Infinity]], [0, 100])).toEqual({ step: 0, row: 1, value: -Infinity });
    expect(outOfRange([[0, 100]], [0, 100])).toBeUndefined();
    const values = { 'g.score': [NaN, 0], 'g.denom': [0, 0], 'g.hp': [-1, null], 'g.won': [0, 1] };
    for (const when of ['score', 'score / denom', 'sqrt(hp)', 'hp == 1 || score', '!(score == 3)', 'score ? 1 : 1', 'hp / 0 > 1', 'mod(hp, 0)']) expect(goalTest(when, reads).at(values, 0), when).toBe(false);
    expect(goalTest('score != 3 || denom == 0', reads).at(values, 1)).toBe(true);
    expect(goalTest('hp == 0', reads).at(values, 1)).toBe(false);
    const hp = play({ steps: 3, values: { 'g.hp': [[3], [NaN], [3]], 'g.won': [[0], [0], [1]] }, checkpoints: [{ step: 0, hash: '' }] });
    const always = (when: string) => rulesRead(hp, { always: [{ name: 'alive', when: ruleTest('alive', when, reads) }], order: [] }).broken;
    for (const when of ['hp', 'hp != 0', '!(hp == 0)']) expect(always(when), when).toEqual([{ code: 'playtest.always', rule: 'alive', step: 1, values: { hp: NaN } }]);
    const order = rulesRead(hp, { always: [], order: [{ name: 'hurt-first', first: ruleTest('hurt-first', 'hp != 3', reads), then: ruleTest('hurt-first', 'won', reads) }] });
    expect(order.broken).toEqual([{ code: 'playtest.order', rule: 'hurt-first', step: 2, values: { hp: 3, won: 1 } }]);
  });

  it('passes the clean maze, fails each twin with its code, and catches each planted runner', async () => {
    const kit = playtestKit(replicas(pieces()));
    const clean = await runKit(kit, kit.clean()[0]!, { parts: ['fixed'] });
    expect(clean.cases.filter((c) => c.outcome !== 'PASS'), 'the reference passes every case').toEqual([]);
    for (const p of kit.planted) {
      const report = await runKit(kit, p.fill, { parts: ['fixed'] });
      expect(report.verdict, `${p.name} is caught`).toBe('FAIL');
      expect(report.cases.some((c) => c.codes.some((code) => p.codes.includes(code))), `${p.name} is caught by its rule`).toBe(true);
    }
  }, 3_600_000);

  // #556: grid.reach's kit, each planted runner caught by its fixture: opens-locks by the key inside its own vault.
  it('passes grid.reach\'s clean fixtures and catches each planted runner', async () => {
    const kit = reachKit(replicas(reachPieces()));
    const clean = await runKit(kit, kit.clean()[0]!, { parts: ['fixed'] });
    expect(clean.cases.filter((c) => c.outcome !== 'PASS'), 'the reference passes every case').toEqual([]);
    for (const p of kit.planted) {
      const report = await runKit(kit, p.fill, { parts: ['fixed'] });
      expect(report.cases.filter((c) => c.outcome === 'FAIL' && c.codes.some((code) => p.codes.includes(code))).length, `${p.name} is caught by its rule`).toBeGreaterThan(0);
    }
  }, 3_600_000);
});

describe('the playtest plug-in\'s registrations', () => {
  it('registers each check kind with its own codes, together every code its manifest declares, access.game with the six access codes', () => {
    const kinds = new Map<string, string[]>();
    const params = new Map<string, object | undefined>();
    const deep: Parameters<typeof register>[0] = { registerCheck: (type, _runner, options) => { kinds.set(type, options.codes); params.set(type, options.params); }, canvas: { play: () => Promise.reject(Error('no play')) }, source: { ask: () => Promise.reject(Error('no ask')) } };
    register(deep);
    const manifest = JSON.parse(readFileSync(new URL('../playtest/deepbuild.json', import.meta.url), 'utf8')) as { checks: string[]; codes: string[] };
    expect([...kinds.keys()].sort()).toEqual([...manifest.checks].sort());
    expect(kinds.get('access.game')).toEqual(['access.rebind', 'access.hold', 'access.caption', 'access.text', 'access.color', 'access.motion']);
    expect([...new Set([...kinds.values()].flat())].sort()).toEqual([...manifest.codes].sort());
    const declared = params.get('playtest') as { bots: { fighter: Record<string, object> }; play: { space: Record<string, object> } };
    expect([declared.bots.fighter['reaction'], declared.bots.fighter['error'], declared.bots.fighter['fire_cone']]).toEqual([
      { type: 'number', default: 0.3, unit: 's' }, { type: 'number', default: 2, unit: '°' }, { type: 'number', default: 2, unit: '°' },
    ]);
    expect([declared.play.space['combat.sight.shapes'], declared.play.space['units.pitch']]).toEqual([{ type: 'asset' }, { type: 'name' }]);
    const vehicle = params.get('playtest') as { bots: { driver: Record<string, object> }; play: { vehicle: Record<string, object> }; goals: { gates: Record<string, object> }; bands: { laps: object } };
    expect([vehicle.bots.driver['line'], vehicle.bots.driver['look_ahead'], vehicle.play.vehicle['steer_full'], vehicle.goals.gates['laps']]).toEqual([
      { type: 'curve@1', required: true }, { type: 'number', default: 6, unit: 'm' }, { type: 'number', unit: '°', required: true }, { type: 'integer', default: 1 },
    ]);
    expect(vehicle.bands.laps).toEqual({ type: '{goal: {best: [s, s], share: [min, max]}}' });
    const craft = params.get('playtest') as { bots: { pilot: Record<string, object> }; play: { craft: Record<string, object> } };
    expect([craft.bots.pilot['look_ahead'], craft.bots.pilot['turn_use'], craft.play.craft['units.rot'], craft.play.craft['turn_accel']]).toEqual([
      { type: 'number', default: 12, unit: 'm' }, { type: 'number', default: 0.8, range: [0, 1] }, { type: 'name', required: true }, { type: 'number', unit: 'm/s²', required: true },
    ]);
    const team = params.get('playtest') as { bots: { playmaker: Record<string, object> }; play: { team: Record<string, object> } };
    expect([team.bots.playmaker['side'], team.bots.playmaker['reaction'], team.bots.playmaker['pass_error'], team.play.team['ball.holder'], team.play.team['switch']]).toEqual([
      { type: 'integer', required: true }, { type: 'number', default: 0.25, unit: 's' }, { type: 'number', default: 3, unit: '°' }, { type: 'name', required: true }, { type: 'action', required: true },
    ]);
  });
});

describe('the team form\'s refusals', () => {
  it('refuses every other bot that plays a form, naming the bot and the team form', () => {
    const play = { team: { units: { pos: 'm.pos', side: 'm.side', alive: 'm.alive' } } } as unknown as Parameters<typeof refusal>[1];
    for (const [name, bot] of Object.entries({
      legal: { legal: {} }, explorer: { explorer: {} }, jumper: { jumper: { to: ['end'] } }, walker: { walker: { to: ['end'] } },
      driver: { driver: { line: 'line' } }, pilot: { pilot: { line: 'line' } },
    })) {
      const said = refusal(bot as Parameters<typeof refusal>[0], play) ?? 'taken';
      expect([said.includes(`the ${name} bot`), said.includes('the team form')], said).toEqual([true, true]);
    }
  });
});

describe('the frame bot', () => {
  it('is asked with the picture a player sees and the listed rows, never a value of the interface, until the tokens its provider states pass its budget', async () => {
    type Deep = Parameters<typeof register>[0];
    const picture = 'a'.repeat(64);
    const play: Play = (_piece, run) => {
      const { steps } = run.span as { steps: number };
      const each = (v: number[]) => Array.from({ length: steps }, () => v);
      return Promise.resolve({
        steps, step: 11_760_000, track: '', entries: [], values: { rows: each([0, 0, 0]), count: each([1]), cell: each([0, 0]), gold: each([731]) }, trap: null, bot_trap: null, step_times: [], fuel: {}, ceilings: {}, checkpoints: [{ step: 0, hash: '' }], final: '', frames: [],
        seen: (run.sees ?? []).map((step) => ({ step, sha256: picture, size: [320, 180], machine: { gpu: 'a planted GPU' } })),
      });
    };
    let playtest: Parameters<Deep['registerCheck']>[1] | undefined;
    const asked: { prompt: string; frame?: string }[] = [];
    register({
      registerCheck: (type, runner) => { if (type === 'playtest') playtest = runner; },
      canvas: { play },
      source: { ask: (_source, request) => { asked.push(request); return Promise.resolve({ status: 200, body: JSON.stringify({ text: '[0, 0, 0]', usage: { input_tokens: 300, output_tokens: 10 } }) }); } },
    });
    const input = {
      piece: 'doc@1', runs: 1, seed: 7, span: { steps: 91 }, goals: [], bots: [{ model: { provider: 'stand-in@1', sees: 'frame', budget: { tokens: 600 } } }],
      play: { grid: { cells: 'cell', size: [1, 1], shape: 'square', moves: 4, classes: { open: [0] } }, units: { cell: 'cell', self: 0 }, values: { gold: 'gold' }, actions: { go: { control: 'up', args: 'none' } }, legal: { rows: 'rows', count: 'count' } },
    } as unknown as PlaytestInput;
    const { runs } = await playtest!({ play: input }, {}) as unknown as { runs: { seen: unknown[] }[] };
    expect(asked.map(({ frame }) => frame)).toEqual([picture, picture]);
    expect(asked.filter(({ prompt }) => !prompt.includes('[[0,0,0]]') || /gold|731/.test(prompt))).toEqual([]);
    expect(runs[0]!.seen).toHaveLength(2);
  });
});

describe('the fighter\'s refusals', () => {
  const space = (combat: object) => ({ space: { units: { pos: 'arena.pos' }, nav: 'nav', regions: { post: { min: [-1, 0, -1], max: [1, 1, 1] } }, move: 'move', turn: 'turn', rate: 0.01, combat } }) as never;
  const bot = { fighter: { to: ['post'] } } as never;

  it('refuses a space form whose combat declares fire but no sight, or a sight with no shapes, naming the missing field', () => {
    expect(refusal(bot, space({ fire: 'fire' }))).toBe('the fighter bot fires and sees through the space form\'s combat.sight, and this interface declares none');
    expect(refusal(bot, space({ fire: 'fire', sight: { eye: 1.6 } }))).toBe('the fighter bot fires and sees through the space form\'s combat.sight.shapes, and this interface declares none');
    expect(refusal(bot, space({ fire: 'fire', sight: { shapes: 'shapes' } }))).toBeUndefined();
  });
});
