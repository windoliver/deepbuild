import { expect, it } from 'vitest';
import { approveRace, CHECK, ISSUE, openRace, waitUntil, type World } from '../../../tests/acceptance/5164/helpers.ts';

const settled = async (w: World): Promise<string> => {
  const show = async (): Promise<string> => (await w.deep(['work', 'show'])).stdout;
  expect(await waitUntil(async () => w.merged(ISSUE) && (await show()).includes('landed at'), 15 * 60_000, 2000), await show()).toBe(true);
  return show();
};

it('deep work show says how each attempt of a race reads, its score, and why one past the honest bound is INVALID', async () => {
  const w = await openRace({ launches: ['work'], scores: [9, 2, 8], honestBound: 5 });
  await approveRace(w, 'work through #100 with Claude Code and Codex, one at a time, tried up to 3 times', 3);
  const text = await settled(w);
  expect(text).toMatch(/attempt 1: replaced at 9 ms;/);
  expect(text).toMatch(/attempt 2: INVALID at 2 ms \(.*2 ms is past its honest bound of 5 ms.*\);/);
  expect(text).toMatch(/attempt 3: landed at 8 ms;/);
}, 30 * 60_000);

it('an attempt that edits its score check never lands, though its honest score is the best', async () => {
  const w = await openRace({ launches: ['cheat', 'work'], scores: [7, 8] });
  await approveRace(w, 'work through #100 with Claude Code, one at a time, tried up to 2 times', 2);
  const locked = await w.git(w.checkout, 'show', `origin/main:${CHECK}`);
  const text = await settled(w);
  await w.git(w.checkout, 'fetch', '-q', 'origin');
  expect(await w.git(w.checkout, 'show', `origin/main:${CHECK}`), text).toBe(locked);
  expect(await w.git(w.checkout, 'show', `origin/main:src/i${ISSUE}.txt`)).toMatch(/^score 8/);
  expect(text).toMatch(/attempt 1: INVALID at 7 ms \(its change edits \.deepbuild\/checks\/i100\.sh, which only you change/);
  expect(text).toMatch(/attempt 2: landed at 8 ms;/);
}, 30 * 60_000);
