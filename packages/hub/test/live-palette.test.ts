import { expect, it } from 'vitest';
import { SIZE, TIMEOUT, answerPrompts, asksOf, buildPiece, drawn, openLive, play, sha256 } from '../../../tests/acceptance/1448/hub/helpers.ts';

it('a cached live picture must fit the next template’s palette even when both prompts are identical', async () => {
  const live = await openLive();
  const tile = { template: 'A blue tile.', slots: {}, per_minute: 60 };
  const broad = { ...tile, palette: ['#1455AA', '#1455AB'] };
  const strict = { ...tile, palette: ['#1455AA'] };
  const picture = drawn(SIZE, SIZE, (x, y) => {
    if (x === 0 && y === 0) return [0, 0, 0, 0];
    if (x === SIZE - 1 && y === SIZE - 1) return [20, 85, 171, 1];
    return [20, 85, 170, 255];
  });
  answerPrompts(live.fixture, new Map([[tile.template, picture]]));
  const piece = buildPiece({
    templates: { broad, strict },
    asks: [{ step: 2, template: 'broad', values: [] }, { step: 180, template: 'strict', values: [] }],
  });
  const run = await play(live, piece, 480);
  expect(run.status).toBe('done');
  expect(asksOf(run)).toMatchObject([
    { template: 'broad', state: 'ready', sha256: sha256(picture) },
    { template: 'strict', state: 'refused', rule: 'live.palette', sha256: null },
  ]);
}, TIMEOUT);
