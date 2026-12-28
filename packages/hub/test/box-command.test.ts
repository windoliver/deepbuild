import { expect, it } from 'vitest';
import { box } from './box-host.js';

function refresher() {
  const ran: string[] = [];
  const { box: b } = box(undefined, { commands: async () => [{ name: 'Refresh board', action: 'board.refresh' }], run: async (action) => { ran.push(action); } });
  return { b, ran };
}

it('"run Refresh board" drafts a proposal that runs the view\'s command only once you approve it', async () => {
  const { b, ran } = refresher();
  const said = await b.say('run Refresh board');
  expect(said.question, 'the proposal names the command').toMatch(/^Run Refresh board\?/);
  expect(ran, 'nothing runs when it is drafted').toEqual([]);
  expect(b.delivered(String(said.ask), 'apply')).toBe(true);
  await b.say('learn again');
  expect(ran).toEqual(['board.refresh']);
});

it('declining a drafted command runs nothing', async () => {
  const { b, ran } = refresher();
  const said = await b.say('run refresh board');
  b.delivered(String(said.ask), 'keep');
  await b.say('learn again');
  expect(ran).toEqual([]);
});

it('a yes that comes after you kept it as it is still runs the command', async () => {
  const { b, ran } = refresher();
  const said = await b.say('run refresh board');
  b.delivered(String(said.ask), 'keep');
  b.delivered(String(said.ask), 'apply');
  await b.say('learn again');
  expect(ran).toEqual(['board.refresh']);
});

it('"run" naming no installed command drafts no command', async () => {
  const { b, ran } = refresher();
  const said = await b.say('run the tests');
  expect(said.question ?? '').not.toMatch(/^Run /);
  expect(said.other, 'other words stay the one input\'s').toBe(true);
  expect(ran).toEqual([]);
});
