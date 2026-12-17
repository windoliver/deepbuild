import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { sha256, type Obj } from '../5904/game.ts';
import { REPO, TIMEOUT, inconclusive, show } from '../5904/helpers.ts';
import { AC, Script, openedFor, played, shown } from './helpers.ts';

const SHOWN = join('target', 'evidence', '5960');
const TASTE = join(REPO, 'tests', 'acceptance', '5960', 'TASTE.json');
const OPENED_MS = 10_000;

function keep(name: string, file: string): string {
  const bytes = readFileSync(file);
  mkdirSync(join(REPO, SHOWN), { recursive: true });
  writeFileSync(join(REPO, SHOWN, name), bytes);
  return sha256(bytes);
}

describe("the game shell shown in the app's own window", () => {
  it(`${AC[6]} the recorded call on exactly this run's pictures of the title, the level select with level 2 unlocked and the pause screen over level 1, made beside the app's picture from before the change, says they look right; without it the run is INCONCLUSIVE`, async () => {
    const hashes = await shown(async (hub) => {
      const title = keep('title.png', await openedFor(hub, OPENED_MS));
      const script = new Script().activate('levels_button', 1).activate('level_1_button', 1).act('collect').pause();
      const pausedAt = script.step;
      script.wait(20).activate('resume_button', 1).act('finish');
      const unlockedAt = script.step;
      const { rows, captures } = await played(hub, script.wait(20), { captureSteps: [pausedAt, unlockedAt] });
      const [paused, select] = [rows[pausedAt]!, rows[unlockedAt]!];
      expect([paused.screen, paused.level, select.screen, select.unlocked], 'the pictures show the pause screen over level 1 and the level select with level 2 unlocked').toEqual(['pause', 0, 'levels', [true, true]]);
      expect(captures.map((c) => existsSync(String(c['file']))), `the report lists the two captures as files: ${show(captures)}`).toEqual([true, true]);
      return { 'title.png': title, 'pause.png': keep('pause.png', captures[0]!['file']), 'level-select.png': keep('level-select.png', captures[1]!['file']) };
    });
    const listed = Object.entries(hashes).map(([name, sha]) => `  ${join(SHOWN, name)}  ${sha}`).join('\n');
    console.log(`${AC[6]} this run's pictures:\n${listed}`);
    if (!existsSync(TASTE)) inconclusive(`no taste call is recorded; attach these and the picture from before the change to the PR, show them and record the call in tests/acceptance/5960/TASTE.json\n${listed}`);
    const call = JSON.parse(readFileSync(TASTE, 'utf8')) as Obj;
    expect([call['issue'], call['criterion']], 'TASTE.json: issue and criterion').toEqual([5960, '#5960.89747375']);
    expect(['looks_right', 'looks_wrong'], 'TASTE.json: verdict').toContain(call['verdict']);
    expect([String(call['who'] ?? '').trim() !== '', Number.isNaN(Date.parse(call['when']))], 'TASTE.json: who made the call and when').toEqual([true, false]);
    expect(String(call['before']), 'TASTE.json: the SHA-256 of the picture from before the change').toMatch(/^[0-9a-f]{64}$/);
    const other = Object.entries(hashes).filter(([name, sha]) => call['screenshots']?.[name] !== sha).map(([name]) => name);
    if (other.length) inconclusive(`the recorded call was made on other pictures of ${other.join(', ')}: ${show(call['screenshots'])}; this run's are\n${listed}`);
    expect(call['verdict'], `the call by ${String(call['who'])} at ${String(call['when'])}: ${String(call['note'] ?? '')}`).toBe('looks_right');
  }, TIMEOUT);
});
