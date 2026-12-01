import { expect, it } from 'vitest';
import { holdToInput } from '../src/plays.js';

const bundle = { export: { target: 'web', fallback: 'tour_only' } };
const refusal = "deep.canvas.play: the subject isn't the one test/player's check input gives";

it('a play\'s subject is the one its check\'s input gives, or the play is refused, naming the subject', () => {
  expect(() => holdToInput('test/player', { subject: { export: { fallback: 'tour_only', target: 'web' } } }, { subject: bundle })).not.toThrow();
  expect(() => holdToInput('test/player', { subject: bundle }, {})).toThrow(refusal);
  expect(() => holdToInput('test/player', { subject: { export: { target: 'web', fallback: 'page' } } }, { subject: bundle })).toThrow(refusal);
});
