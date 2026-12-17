import { describe, expect, it } from 'vitest';
import { FULL, TIMEOUT, none, useBuilds, useChildren, useClosers, useTemp } from '../549/helpers.ts';
import { cornerMisses } from '../3989/helpers.ts';
import { AC, SIZE, exportFramed, playerPicture } from './helpers.ts';

const builds = useBuilds({ show: [FULL] });
useChildren();
const temp = useTemp();
const closing = useClosers();

describe(`${AC[2]} the web player's picture of a nine_patch@1`, () => {
  it(`${AC[2]} each of the frame's four corner rects in Chrome holds its source corner's pixels 1:1, as each does in deep-show's own picture of the document`, async () => {
    const { out, liveView } = await exportFramed(builds.show(), temp, 'the plate exported to the web');
    expect([liveView.width, liveView.height], 'deep-show\'s picture is the document\'s size').toEqual(SIZE);
    none(cornerMisses(liveView, 'deep-show\'s own picture').map((m) => m.what), 'the four corner rects of deep-show\'s picture against the source\'s corners');
    const played = await playerPicture(out, closing, 'the plate in the web player');
    expect([played.width, played.height], 'the player\'s canvas is captured at the document\'s size').toEqual(SIZE);
    none(cornerMisses(played, 'the web player').map((m) => m.what), 'the four corner rects of the web player\'s picture against the source\'s corners');
  }, TIMEOUT);
});
