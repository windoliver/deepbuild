import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, expect, it } from 'vitest';
import { Box } from '../src/box.ts';

const roots: string[] = [];
afterAll(() => { for (const r of roots) rmSync(r, { recursive: true, force: true }); });

function box(commands: { name: string; action: string }[]): { box: Box; ran: string[] } {
  const root = mkdtempSync(join(tmpdir(), 'box-command-'));
  roots.push(root);
  const ran: string[] = [];
  let n = 0;
  const b = new Box({
    root, plant: undefined, now: () => Date.UTC(2026, 11, 3),
    raise: async () => `ask:${++n}`,
    folders: async () => [], lessons: async () => [], forget: async () => undefined, learn: async () => undefined, approved: async () => undefined,
    commands: async () => commands, run: async (action) => { ran.push(action); },
  });
  return { box: b, ran };
}

it('"run Refresh board" drafts a proposal that runs the view\'s command only once you approve it', async () => {
  const { box: b, ran } = box([{ name: 'Refresh board', action: 'board.refresh' }]);
  const said = await b.say('run Refresh board');
  expect(said.question, 'the proposal names the command').toMatch(/^Run Refresh board\?/);
  expect(ran, 'nothing runs when it is drafted').toEqual([]);
  expect(b.delivered(String(said.ask), 'apply')).toBe(true);
  await b.say('learn again');
  expect(ran).toEqual(['board.refresh']);
});

it('declining a drafted command runs nothing', async () => {
  const { box: b, ran } = box([{ name: 'Refresh board', action: 'board.refresh' }]);
  const said = await b.say('run refresh board');
  b.delivered(String(said.ask), 'keep');
  await b.say('learn again');
  expect(ran).toEqual([]);
});

it('a yes that comes after you kept it as it is still runs the command', async () => {
  const { box: b, ran } = box([{ name: 'Refresh board', action: 'board.refresh' }]);
  const said = await b.say('run refresh board');
  b.delivered(String(said.ask), 'keep');
  b.delivered(String(said.ask), 'apply');
  await b.say('learn again');
  expect(ran).toEqual(['board.refresh']);
});

it('"run" naming no installed command drafts no command', async () => {
  const { box: b, ran } = box([{ name: 'Refresh board', action: 'board.refresh' }]);
  const said = await b.say('run the tests');
  expect(said.question ?? '').not.toMatch(/^Run /);
  expect(said.other, 'other words stay the one input\'s').toBe(true);
  expect(ran).toEqual([]);
});
