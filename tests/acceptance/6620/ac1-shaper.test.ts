import { it } from 'vitest';
import { AC, TIMEOUT, none } from './helpers.ts';
import { differencesFromTheApp } from './web-sound.ts';

it(`${AC[1]} a web bundle's own sound module renders the app's mix bit for bit, without a shaper and then through a tanh shaper at oversample 2 and at 4`, () => {
  none(differencesFromTheApp(), 'the piece without the shaper');
  none([...differencesFromTheApp(2), ...differencesFromTheApp(4)], 'the piece through the shaper');
}, TIMEOUT);
