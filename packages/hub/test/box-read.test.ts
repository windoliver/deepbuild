import { expect, it } from 'vitest';
import { box } from './box-host.js';

it('the box reads a rule change as a change and task words as none, drafting nothing and changing nothing', async () => {
  const { box: b, config, asks } = box({ sounds: true });
  expect(await b.reads('turn sounds off')).toEqual({ change: true });
  expect(await b.reads('use Chinese')).toEqual({ change: true });
  expect(await b.reads('make the checkout page load faster')).toEqual({ change: false });
  expect(asks).toEqual([]);
  expect(config()).toEqual({ sounds: true });
});
