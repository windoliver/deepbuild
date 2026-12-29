import { describe, expect, it } from 'vitest';
import { unitsFor } from '../playtest/bots.ts';
import { outcomeOf } from '../playtest/judge.ts';
import type { PlayAnswer } from '../playtest/types.ts';

describe('a party the player switches between', () => {
  it('measures the unit self names, so a unit that drifts never hides a controlled one that stands still', () => {
    const values = { pos: Array.from({ length: 6 }, (_, k) => [[0, 0], [k, 0]]), me: [1, 1, 0, 0, 0, 0] };
    const run: PlayAnswer = { steps: 6, step: 1, track: '', entries: [], values, trap: null, bot_trap: null, step_times: [], fuel: {}, ceilings: {}, checkpoints: [], final: '', frames: [] };
    const judged = (party?: { self: string; pos: string }): unknown => outcomeOf(run, [], { measure: 'pos', by: 1, within: 3 }, undefined, party);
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
});
