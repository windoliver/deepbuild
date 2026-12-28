import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { logicGame, sha256, type Obj } from './fixtures.ts';
import { AC, REPO, TIMEOUT, exported, inconclusive, opened, shellGame, show } from './helpers.ts';

const SHOWN = join('target', 'evidence', '5959');
const TASTE = join(REPO, 'tests', 'acceptance', '5959', 'TASTE.json');
const MEDIA = join(REPO, 'docs', 'evidence', '5959', 'media.json');
const FRAMES = 120;

describe('an exported game opened in the web player, shown', () => {
  it(`${AC[6]} the recorded call on this run's pictures of the logic game and the shell game 2 s after opening, beside the two from before the change, says they look right; without it the run is INCONCLUSIVE`, async () => {
    const pictures: Record<string, Buffer> = {};
    const steps: Record<string, number> = {};
    for (const [name, piece] of [['logic-game.png', logicGame()], ['shell-game.png', shellGame()]] as const) {
      await opened(exported(piece), async (page) => {
        await page.until((r) => !r.paused, 2_000);
        await page.frames(FRAMES);
        pictures[name] = await page.screenshot();
        const read = await page.read();
        steps[name] = read.shell ? read.shell['steps'][0]?.step ?? 0 : read.step;
      }, { held: true });
    }
    mkdirSync(join(REPO, SHOWN), { recursive: true });
    for (const [name, bytes] of Object.entries(pictures)) writeFileSync(join(REPO, SHOWN, name), bytes);
    const listed = Object.entries(pictures).map(([name, bytes]) => `  ${join(SHOWN, name)}  ${sha256(bytes)}`).join('\n');
    console.log(`${AC[6]} this run's pictures:\n${listed}`);
    expect(Object.entries(steps).filter(([, step]) => step < FRAMES - 1), 'the pictures of a game that stays on its first step').toEqual([]);

    if (!existsSync(TASTE)) inconclusive(`no taste call is recorded; attach these and the two from the base commit to the PR, show them and record the call in tests/acceptance/5959/TASTE.json\n${listed}`);
    const call = JSON.parse(readFileSync(TASTE, 'utf8')) as Obj;
    expect([call['issue'], call['criterion']], 'TASTE.json: issue and criterion').toEqual([5959, AC[6].slice(4)]);
    expect(['looks_right', 'looks_wrong'], 'TASTE.json: verdict').toContain(call['verdict']);
    expect([String(call['who'] ?? '').trim() !== '', Number.isNaN(Date.parse(call['when']))], 'TASTE.json: who made the call and when').toEqual([true, false]);
    const other = Object.entries(pictures).filter(([name, bytes]) => call['screenshots']?.[`after-${name}`] !== sha256(bytes)).map(([name]) => name);
    if (other.length) inconclusive(`the recorded call was made on other pictures of ${other.join(', ')}: ${show(call['screenshots'])}; this run's are\n${listed}`);
    const attached = existsSync(MEDIA) ? JSON.parse(readFileSync(MEDIA, 'utf8')) as Obj[] : [];
    const missing = Object.keys(pictures).flatMap((name) => [`before-${name}`, `after-${name}`])
      .filter((name) => !attached.some((row) => row['name'] === name && row['sha256'] === call['screenshots']?.[name]));
    if (missing.length) inconclusive(`docs/evidence/5959/media.json lists no ${missing.join(', ')} with the hash the call gives`);
    expect(call['verdict'], `the call by ${String(call['who'])} at ${String(call['when'])}: ${String(call['note'] ?? '')}`).toBe('looks_right');
  }, TIMEOUT);
});
