import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { GOAL, KEYS, KICK, sha256, type Obj } from './game.ts';
import { AC, REPO, TIMEOUT, exported, show } from './helpers.ts';
import { FRAMES, HELD_AT } from './judges.ts';
import { Player, animated, pictureFile } from './page.ts';

const TASTE = join(REPO, 'tests', 'acceptance', '6003', 'TASTE.json');
const [FILMED_FROM, FILMED_TO, PICTURED, STEPS_A_PICTURE] = [GOAL - 90, HELD_AT + 120, 120, 4];
const inconclusive = (why: string): never => expect.fail(`INCONCLUSIVE: ${why}; this is not a pass`);

describe('an instant replay shown in the web player', () => {
  it(`${AC[8]} the recorded call on exactly this run's pictures of the frame before the goal, a replay frame with its tag and the first frame after play resumes, and on its recording, says they look right; without it the run is INCONCLUSIVE`, async () => {
    const player = await Player.open(exported());
    const film: Buffer[] = [];
    const filmed = async (steps: number): Promise<void> => { for (let i = 0; i < steps; i += STEPS_A_PICTURE) { film.push(await player.screenshot(0.5)); await player.steps(STEPS_A_PICTURE); } };
    await player.enterLevel();
    await player.toLevelStep(KICK);
    await player.press(KEYS.kick);
    await player.toLevelStep(FILMED_FROM);
    await filmed(GOAL - FILMED_FROM - 2);
    await player.toLevelStep(GOAL);
    const before = await player.screenshot();
    await filmed(HELD_AT - GOAL - 4);
    await player.toLevelStep(HELD_AT + 1);
    const opened = await player.steps(1);
    expect([opened.screen, opened.replay], `the goal at level step ${GOAL} opens its replay in the page: ${show(opened)}`).toEqual(['replay', 0]);
    await filmed(PICTURED);
    const replayed = await player.screenshot();
    await filmed(FRAMES - PICTURED - STEPS_A_PICTURE);
    const resumed = await player.toLevelStep(HELD_AT + 2);
    expect([resumed.screen, resumed.level_step], 'play resumes at the step after the held one').toEqual([null, HELD_AT + 2]);
    const after = await player.screenshot();
    await filmed(FILMED_TO - HELD_AT);

    const pictures: Record<string, Buffer> = { 'before-the-goal.png': before, 'replay.png': replayed, 'after-the-replay.png': after, 'goal-replay-restart.apng': animated(film, STEPS_A_PICTURE) };
    mkdirSync(join(REPO, dirname(pictureFile('replay.png'))), { recursive: true });
    for (const [name, bytes] of Object.entries(pictures)) writeFileSync(join(REPO, pictureFile(name)), bytes);
    const hashes = Object.fromEntries(Object.entries(pictures).map(([name, bytes]) => [name, sha256(bytes)]));
    const listed = Object.entries(hashes).map(([name, sha]) => `  ${pictureFile(name)}  ${sha}`).join('\n');
    console.log(`${AC[8]} this run's pictures and recording:\n${listed}`);
    if (!existsSync(TASTE)) inconclusive(`no taste call is recorded; attach these to the PR, show them and record the call in tests/acceptance/6003/TASTE.json\n${listed}`);
    const call = JSON.parse(readFileSync(TASTE, 'utf8')) as Obj;
    expect([call['issue'], call['criterion']], 'TASTE.json: issue and criterion').toEqual([6003, '#6003.2a7681af']);
    expect(['looks_right', 'looks_wrong'], 'TASTE.json: verdict').toContain(call['verdict']);
    expect([String(call['who'] ?? '').trim() !== '', Number.isNaN(Date.parse(call['when']))], 'TASTE.json: who made the call and when').toEqual([true, false]);
    const other = Object.keys(hashes).filter((name) => call['screenshots']?.[name] !== hashes[name]);
    if (other.length) inconclusive(`the recorded call was made on other pictures of ${other.join(', ')}: ${show(call['screenshots'])}; this run's are\n${listed}`);
    expect(call['verdict'], `the call by ${String(call['who'])} at ${String(call['when'])}: ${String(call['note'] ?? '')}`).toBe('looks_right');
  }, TIMEOUT);
});
