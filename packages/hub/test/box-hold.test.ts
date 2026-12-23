import { expect, it } from 'vitest';
import { box } from './box-host.js';

const SETTINGS = { asks: { fold: 5, hold: '10s' } };

it('approving "hold for 30 s" in the box sets the hold to 30 s, keeping your other ask settings', async () => {
  const { box: b, config } = box(SETTINGS);
  const said = await b.say('hold for 30 s');
  expect(said.question).toMatch(/30 s/);
  expect(config(), 'nothing changes before you approve').toEqual(SETTINGS);
  b.delivered(String(said.ask), 'apply');
  await b.say('learn again');
  expect(config()).toEqual({ asks: { fold: 5, hold: '30s' } });
});

it('5 s is refused naming the 10 s floor and 121 s naming the 120 s ceiling, and the hold stays as it was', async () => {
  const { box: b, config } = box(SETTINGS);
  const short = await b.say('hold for 5 s');
  expect(short.ask).toBeUndefined();
  expect(short.unread).toMatch(/shorter than 10 s/);
  const long = await b.say('set the hold to 121 seconds');
  expect(long.ask).toBeUndefined();
  expect(long.unread).toMatch(/longer than 120 s/);
  expect(config()).toEqual(SETTINGS);
});

it('a planted box that takes 5 s drafts it', async () => {
  const { box: b } = box(SETTINGS, { plant: 'hold-takes-five' });
  expect((await b.say('hold for 5 s')).question).toMatch(/5 s/);
});
