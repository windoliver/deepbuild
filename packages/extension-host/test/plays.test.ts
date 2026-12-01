import { expect, it } from 'vitest';
import { holdToInput } from '../src/plays.js';

const bundle = { export: { target: 'web', fallback: 'tour_only' } };
const refusal = (what: string): string => `deep.canvas.play: the ${what} isn't the one test/player's check input gives`;

it('a play\'s subject and play interface are the ones its check\'s input gives, or the play is refused, naming which', () => {
  expect(() => holdToInput('test/player', { subject: { export: { fallback: 'tour_only', target: 'web' } }, play: { turn: 'maze.turn' } }, { subject: bundle, play: { turn: 'maze.turn' } })).not.toThrow();
  expect(() => holdToInput('test/player', { subject: bundle }, {})).toThrow(refusal('subject'));
  expect(() => holdToInput('test/player', { subject: { export: { target: 'web', fallback: 'page' } } }, { subject: bundle })).toThrow(refusal('subject'));
  expect(() => holdToInput('test/player', { play: { turn: 'maze.turns' } }, { play: { turn: 'maze.turn' } })).toThrow(refusal('play interface'));
});
