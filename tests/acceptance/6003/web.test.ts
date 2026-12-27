import { describe, expect, it } from 'vitest';
import { GOAL, KICK, KEYS } from './game.ts';
import { AC, TIMEOUT, exported, game, none, replica, show } from './helpers.ts';
import { FRAMES, HELD_AT, replaysIn } from './judges.ts';
import { Player, pageFailures } from './page.ts';

const [SECOND_KICK, TO, SKIPPED_AFTER] = [1800, 3600, 120];

describe('instant replays in the web player', () => {
  it(`${AC[7]} the journey to level step 3,600, played by keys in headless Chrome through one whole replay and one skipped, gives the replica's shell rows, level steps and full-state hashes at every step`, async () => {
    const player = await Player.open(exported());
    await player.enterLevel();
    await player.toLevelStep(KICK);
    await player.press(KEYS.kick);
    await player.toLevelStep(HELD_AT + 1);
    const opened = await player.steps(1);
    expect([opened.screen, opened.replay], `the goal at level step ${GOAL} opens its replay in the page: ${show(opened)}`).toEqual(['replay', 0]);
    await player.steps(60);
    await player.press(KEYS.kick);
    await player.toLevelStep(SECOND_KICK);
    await player.press(KEYS.kick);
    await player.toLevelStep(SECOND_KICK + HELD_AT + 1 - KICK);
    await player.steps(SKIPPED_AFTER);
    await player.press('Enter');
    await player.toLevelStep(TO);
    const { rows, inputs, size } = await player.played();
    expect(replaysIn(rows).map((r) => r.rows.length), 'the page shows one replay whole and skips the other').toEqual([FRAMES, SKIPPED_AFTER]);
    const same = await (await replica()).shell(game(), { journey: 'inputs', inputs, steps: rows.length, size }, 'the keys the page recorded');
    expect(same.rows.length, 'the replica runs as many shell steps').toBe(rows.length);
    none(pageFailures(rows, same.rows), 'the web player against the replica, row by row');
  }, TIMEOUT);
});
