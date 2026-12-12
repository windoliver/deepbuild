import { expect, it } from 'vitest';
import {
  TIMEOUT, answerPrompts, buildPiece, failsNaming, fill, keptOff, markedPicture, none, openLive, play, playedFailures,
  rowOf, sha256, show, shownFrom, stepsOf, unmarkedPicture,
} from '../1448/hub/helpers.ts';

const tile = {
  template: 'A {pattern} tile.', slots: { pattern: ['spotted', 'striped'] }, per_minute: 60,
  rules: ['live.palette'], palette: ['#c85a28', '#1ea0d2', '#1448a9'],
};
const spotted = markedPicture();
const striped = unmarkedPicture();
const steps = 600;

async function judgePalette(plant?: string): Promise<string[]> {
  const live = await openLive(plant);
  const piece = buildPiece({
    templates: { tile }, images: ['spotted', 'striped'],
    asks: [
      { step: 2, template: 'tile', values: [0], shows: 'spotted' },
      { step: 4, template: 'tile', values: [1], shows: 'striped' },
    ],
  });
  answerPrompts(live.fixture, new Map([[fill(tile, [0]), spotted], [fill(tile, [1]), striped]]));
  const run = await play(live, piece, steps);
  none(playedFailures(run, steps, 'the two tiles'), 'live.play');
  const frames = stepsOf(live, piece, run, steps);
  expect(frames).toHaveLength(steps);
  const off = rowOf(run, fill(tile, [0]));
  const within = rowOf(run, fill(tile, [1]));
  const failures = keptOff(frames, 'spotted', sha256(spotted), 'the off-palette tile');
  if (off?.state !== 'refused' || off.rule !== 'live.palette' || off.sha256 !== null) {
    failures.push(`the tile with one #1448a8 pixel should be refused by live.palette, got ${show(off)}`);
  }
  if (within?.sha256 !== sha256(striped) || within.rule !== null) {
    failures.push(`the striped tile should show unchanged, got ${show(within)}`);
  }
  return [...failures, ...shownFrom(frames, 'striped', within)];
}

it('AC1 #5537.12879a38 live.palette keeps the fallback for one off-palette pixel, shows the in-palette tile and catches live-shows-then-checks', async () => {
  const actual = await judgePalette();
  const planted = await judgePalette('live-shows-then-checks');
  failsNaming(planted, /^step \d+ \(frame .+\): the image spotted shows the off-palette tile/, 'live-shows-then-checks');
  none(actual, 'live.palette');
}, TIMEOUT);
