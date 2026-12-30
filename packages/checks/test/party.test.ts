import { describe, expect, it } from 'vitest';
import { runDominance, type PlayedInput } from '../catalog/dominance.ts';
import { runAccess } from '../playtest/access.ts';
import { runAgree } from '../playtest/agree.ts';
import { partyLegs } from '../playtest/bots.ts';
import { runEdges } from '../playtest/edges.ts';
import { gateTest, type PlayIface } from '../playtest/iface.ts';
import { outcomeOf } from '../playtest/judge.ts';
import { runPlaytest } from '../playtest/run.ts';
import type { Play, PlayAnswer, PlaytestInput } from '../playtest/types.ts';

const run: PlayAnswer = { steps: 6, step: 1, track: '', entries: [], values: {}, trap: null, bot_trap: null, step_times: [], fuel: {}, ceilings: {}, checkpoints: [], final: '', frames: [] };

describe('a party the player switches between', () => {
  it('measures the unit self names, so a unit that drifts never hides a controlled one that stands still', () => {
    const values = { pos: Array.from({ length: 6 }, (_, k) => [[0, 0], [k, 0]]), me: [1, 1, 0, 0, 0, 0] };
    const judged = (party?: { self: string; pos: string }): unknown => outcomeOf({ ...run, values }, [], { measure: 'pos', by: 1, within: 3 }, undefined, party);
    expect(judged({ self: 'me', pos: 'pos' })).toMatchObject({ kind: 'stuck', from_step: 2, step: 5 });
    expect(judged()).toMatchObject({ kind: 'ended' });
  });

  it('counts a gates goal on a space ride by the unit self names at each step', () => {
    const box = (x: number) => ({ min: [x, 0, 0], max: [x + 1, 1, 1] });
    const play = { space: { units: { pos: 'pos', self: 'me' }, regions: { a: box(0), b: box(5) }, ride: {} } } as unknown as PlayIface;
    const goal = gateTest({ gates: ['a', 'b'] }, play);
    expect(goal.reads).toEqual(['pos', 'me']);
    const values = { pos: Array.from({ length: 3 }, () => [[0, 0, 0], [5, 0, 0]]), me: [0, 0, 1] };
    expect([0, 1, 2].map((k) => goal.at(values, k))).toEqual([false, false, true]);
  });

  it('gives each leg of to the unit whose every region it leads to, in the goal\'s order', () => {
    const party = { self: 'me', pos: 'pos' };
    const goals = [{ name: 'home', when: { every: [{ region: 'red', unit: 0 }, { region: 'blue', unit: 2 }] } }];
    const legs = (to: string[]): unknown => partyLegs({ jumper: { to } }, goals, party);
    expect(legs(['bridge', 'blue', 'gate', 'red'])).toEqual({ party: { to: ['gate', 'red', 'bridge', 'blue'], units: [0, 0, 2, 2] } });
    expect(legs(['red', 'camp'])).toEqual({ party: { to: ['red', 'blue', 'camp'], units: [0, 2, 2] } });
    expect(partyLegs({ jumper: { to: ['red'] } }, goals, undefined)).toEqual({});
  });

  it('hands each play the bot the brief gives, unchanged, with the legs beside it: a run, the soak, an access run and an edges run', async () => {
    const bot = { jumper: { to: ['blue', 'red'] } };
    const box = { x0: 0, y0: 0, x1: 1, y1: 1 };
    const input: PlaytestInput = {
      piece: 'party@1', bots: [bot], seed: 1, runs: 1, span: { steps: 2 }, soak: { bot, steps: 2, limits: {} },
      goals: [{ name: 'home', when: { every: [{ region: 'red', unit: 0 }, { region: 'blue', unit: 1 }] } }],
      play: { side: { units: { pos: 'p.pos', self: 'p.me' }, regions: { red: box, blue: box }, body: { w: 0.5, h: 0.5 }, run: 6, jump: 2.5, level: 'l' } } as unknown as PlayIface,
    };
    const played: { bot: unknown; party: unknown }[] = [];
    const play: Play = async (_, r) => {
      if (r.bot && (r.span as { steps: number }).steps > 0) played.push({ bot: r.bot, party: r.party });
      return Object.assign({ tests: [] }, run, { steps: 2, step: 11_760_000, values: { 'p.pos': [[[0, 0], [0, 0]], [[0, 0], [0, 0]]], 'p.me': [0, 0] } });
    };
    await runPlaytest(input, play);
    await runAccess(input, play);
    await runEdges({ playtest: 'kit', seed: 1 }, input, play);
    expect(played).toEqual(Array.from({ length: 4 }, () => ({ bot, party: { to: ['red', 'blue'], units: [0, 1] } })));
  });

  it('leads access.game\'s refusal of a self of the wrong type with play.missing, naming units.self', async () => {
    const wrong: Play = async () => { throw Error(JSON.stringify({ code: 'play.missing', message: 'units.self: an f64 array' })); };
    const r = await runAccess({ piece: 'party@1', bots: [], seed: 1 }, wrong);
    expect(r.failures.map((f) => f.message)).toEqual(['play.missing: units.self: an f64 array']);
  });

  it('has catalog.dominance refuse a playtest that switches between units before any run, naming the playtest', async () => {
    const input = (self: unknown): PlayedInput => ({
      piece: 'party@1', bots: [{ jumper: { to: ['red', 'blue'] } }], seed: 1, play: { side: { units: { pos: 'p.pos', self } } },
      goals: [{ name: 'won', when: 'p.won' }, { name: 'home', when: { every: [{ region: 'red', unit: 0 }, { region: 'blue', unit: 1 }] } }],
    } as unknown as PlayedInput);
    const plays: string[] = [];
    for (const self of ['p.me', { name: 'p.me', range: [0, 1] }]) {
      const r = await runDominance({ playtest: 'kit', catalog: 'none', table: 'items', offered: 'p.o', taken: 'p.t', goal: 'won', limit: 0.1 }, input(self), undefined, async (piece) => { plays.push(piece); throw Error('played'); });
      expect(r.outcome).not.toBe('passed');
      expect(r.failures.map((f) => f.message).join()).toMatch(/refused before any run: the playtest kit switches between the units of a party/);
    }
    expect(plays).toEqual([]);
  });

  it('never passes controls.agree on a self that names no unit or a dead one, named by an array or a number', async () => {
    const input = (self: string | number): PlaytestInput => ({
      piece: 'party@1', bots: [], seed: 1,
      play: { side: { units: { pos: 'p.pos', alive: 'p.alive', self }, body: { w: 0.5, h: 0.5 }, run: 6, jump: 2.5, level: 'l' }, actions: { move: { control: 'pad', action: 'left', args: 'stick' } } } as unknown as PlayIface,
    });
    const agree = { playtest: 'kit', hold: 3, expect: { move: { speed: 6 } } };
    const answers = (me: number): Play => async () => ({ ...run, steps: 3, step: 11_760_000, values: { 'p.pos': [[[0, 0]], [[0, 0]], [[0, 0]]], 'p.alive': [[1], [1], [0]], 'p.me': [0, 0, me] } });
    const read = (self: string | number, me: number) => runAgree(agree, agree, input(self), answers(me));
    for (const me of [0, 2]) {
      const r = await read('p.me', me);
      expect(r.outcome).not.toBe('passed');
      expect(r.failures.map((f) => f.message).join()).toMatch(new RegExp(`^play\\.self: .* is ${me} at step 2,`));
    }
    expect((await read(5, 0).catch((e: unknown) => ({ outcome: String(e) }))).outcome).not.toBe('passed');
  });
});
