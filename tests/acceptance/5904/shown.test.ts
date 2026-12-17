import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { TRANSITION, sha256, type Obj } from './game.ts';
import { AC, REPO, TIMEOUT, inconclusive, playing, show } from './helpers.ts';

const SHOWN = join('target', 'evidence', '5904');
const TASTE = join(REPO, 'tests', 'acceptance', '5904', 'TASTE.json');

describe('the game shell shown in the web player', () => {
  it(`${AC[8]} the recorded call on exactly this run's pictures of the title, the level select with level 2 unlocked and the pause screen over level 1 says they look right; without it the run is INCONCLUSIVE`, async () => {
    const pictures: Record<string, Buffer> = await playing({}, async (p) => {
      await p.steps(30);
      const title = await p.screenshot();
      await p.activate('levels_button');
      await p.activate('level_1_button');
      await p.act('collect');
      await p.pause();
      const paused = await p.steps(TRANSITION + 30);
      const pause = await p.screenshot();
      await p.activate('resume_button');
      await p.act('finish');
      const select = await p.steps(TRANSITION + 30);
      expect([paused.screen, paused.level, select.screen, select.unlocked], 'the pictures show the pause screen over level 1 and the level select with level 2 unlocked').toEqual(['pause', 0, 'levels', [true, true]]);
      return { 'title.png': title, 'pause.png': pause, 'level-select.png': await p.screenshot() };
    });
    mkdirSync(join(REPO, SHOWN), { recursive: true });
    for (const [name, bytes] of Object.entries(pictures)) writeFileSync(join(REPO, SHOWN, name), bytes);
    const hashes = Object.fromEntries(Object.entries(pictures).map(([name, bytes]) => [name, sha256(bytes)]));
    const listed = Object.entries(hashes).map(([name, sha]) => `  ${join(SHOWN, name)}  ${sha}`).join('\n');
    console.log(`${AC[8]} this run's pictures:\n${listed}`);
    if (!existsSync(TASTE)) inconclusive(`no taste call is recorded; attach these to the PR, show them and record the call in tests/acceptance/5904/TASTE.json\n${listed}`);
    const call = JSON.parse(readFileSync(TASTE, 'utf8')) as Obj;
    expect([call['issue'], call['criterion']], 'TASTE.json: issue and criterion').toEqual([5904, '#5904.bd33debf']);
    expect(['looks_right', 'looks_wrong'], 'TASTE.json: verdict').toContain(call['verdict']);
    expect([String(call['who'] ?? '').trim() !== '', Number.isNaN(Date.parse(call['when']))], 'TASTE.json: who made the call and when').toEqual([true, false]);
    const other = Object.keys(hashes).filter((name) => call['screenshots']?.[name] !== hashes[name]);
    if (other.length) inconclusive(`the recorded call was made on other pictures of ${other.join(', ')}: ${show(call['screenshots'])}; this run's are\n${listed}`);
    expect(call['verdict'], `the call by ${String(call['who'])} at ${String(call['when'])}: ${String(call['note'] ?? '')}`).toBe('looks_right');
  }, TIMEOUT);
});
