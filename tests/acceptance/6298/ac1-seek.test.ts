import { loadavg } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { FULL, TIMEOUT, useFileTemp, useShow } from '../172/helpers.ts';
import base from './base-hashes.json' with { type: 'json' };
import { judgeSeeks, type Round } from './judge.ts';
import { AC, exportPage, inChrome, onBasePlayer, seekOnFreshPage } from './pages.ts';
import { PAGES, gears } from './program.ts';

const TO = 1750;
const MOST_ROUNDS = 6;
const SIZES = ['small', 'large'] as const;
type Outs = Record<(typeof SIZES)[number], string>;

const show = useShow([FULL]);
const temp = useFileTemp();
let exported: Outs | undefined;
const pages = (): Outs => exported ??= {
  small: exportPage(show(FULL), gears(PAGES.small), temp(), 'the page with 640 KiB').out,
  large: exportPage(show(FULL), gears(PAGES.large), temp(), 'the page with 16 MiB').out,
};

async function judgedSeeks(outs: Outs, what: string): Promise<ReturnType<typeof judgeSeeks>> {
  return inChrome(async (chrome) => {
    const rounds: Round[] = [];
    for (;;) {
      const round: Round = { large: 0, small: 0 };
      for (const size of rounds.length % 2 ? SIZES.toReversed() : SIZES) {
        const { ms, shown } = await seekOnFreshPage(chrome, outs[size], [TO], `${what}, ${size}`);
        expect(shown[0]!.state, `${what}, ${size}: the seek lands on the state step ${TO} leaves`).toEqual(base.at[TO].state);
        round[size] = ms;
      }
      rounds.push(round);
      const judged = judgeSeeks(rounds);
      console.log(`${AC[1]} ${what}: ${judged.status}; ${judged.shown}; load ${loadavg()[0]!.toFixed(0)}`);
      if (judged.status !== 'INCONCLUSIVE' || rounds.length === MOST_ROUNDS) return judged;
    }
  });
}

describe(`${AC[1]} a seek's time doesn't follow the memory a program declares`, () => {
  it(`${AC[1]} a page whose program declares 16 MiB seeks from the start to 2:55 in at most 1.5 times the time the same page takes with 640 KiB`, async () => {
    const { status, shown } = await judgedSeeks(pages(), 'the player of this checkout');
    expect(status, shown).toBe('PASS');
  }, TIMEOUT);

  it(`${AC[1]} the same two pages on the player of the commit before the fix fail it`, async () => {
    const { small, large } = pages();
    const { status, shown } = await judgedSeeks({ small: onBasePlayer(small, join(temp(), 'web')), large: onBasePlayer(large, join(temp(), 'web')) }, 'the base\'s player');
    expect(status, shown).toBe('FAIL');
  }, TIMEOUT);
});
