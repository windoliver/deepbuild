import { describe, it } from 'vitest';
import {
  AT, BADGE_OVER_READOUT, CLEAR_BADGE, READOUT, TIMEOUT, boxText, differingBox, failsNaming, firedAndAskedBack, holds, inSeconds, intersect, launchLab, none, presented, screenAt,
  useBins, useFolders,
} from './helpers.ts';

const bin = useBins(['deep-show']);
const folder = useFolders();

function badgeFailures(scale: number, planted?: string): string[] {
  const drawn = (readout: boolean) => {
    const fired = firedAndAskedBack(launchLab({ chart: true, readout }));
    const window = screenAt(bin('deep-show'), folder(), folder(), fired.calls, scale, planted);
    presented(window.replies[fired.shown]!, `the launch lab ${readout ? 'with' : 'without'} its readout`);
    return window;
  };
  const full = drawn(true);
  const bare = drawn(false);
  const at = `the window at scale ${scale}, ${inSeconds(AT)}`;
  const failures: string[] = [];
  const readout = full.items[READOUT];
  if (!readout) failures.push(`${at} reports no box for the readout ${READOUT} in its items (it lists ${Object.keys(full.items).join(', ') || 'none'})`);
  if (full.badges.length !== 1) failures.push(`${at} reports ${full.badges.length} name badges, not the one on the lab's panel`);
  const pixels = differingBox(full.image, bare.image, scale);
  if (!pixels) failures.push(`${at} draws no readout: it is the same with and without it`);
  if (readout && pixels && !holds(readout, pixels, 1)) failures.push(`${at} draws the readout's pixels in ${boxText(pixels)}, outside the readout's box ${boxText(readout)}`);
  const badge = full.badges[0];
  if (readout && badge && intersect(readout, badge.box)) failures.push(`${at}: the readout's box ${boxText(readout)} and the name badge's box ${boxText(badge.box)} intersect`);
  return failures;
}

describe(`${CLEAR_BADGE} the launch lab's readout and its panel's name badge don't overlap in the window`, () => {
  it(`${CLEAR_BADGE} at scale 1 the window of the launch lab 7.45 s after the fire reports the readout's box and the name badge's box apart, with the readout drawn inside its box`, () => {
    none(badgeFailures(1), 'the readout and the badge at scale 1');
  }, TIMEOUT);

  it(`${CLEAR_BADGE} at scale 2 the window of the launch lab 7.45 s after the fire reports the readout's box and the name badge's box apart, with the readout drawn inside its box`, () => {
    none(badgeFailures(2), 'the readout and the badge at scale 2');
  }, TIMEOUT);

  it(`${CLEAR_BADGE} a planted window that lays the readout where the base does, under the badge (${BADGE_OVER_READOUT}), fails at scales 1 and 2, naming the intersecting boxes`, () => {
    failsNaming(badgeFailures(1, BADGE_OVER_READOUT), ['scale 1', 'intersect'], 'the window at scale 1 under the plant');
    failsNaming(badgeFailures(2, BADGE_OVER_READOUT), ['scale 2', 'intersect'], 'the window at scale 2 under the plant');
  }, TIMEOUT);
});
