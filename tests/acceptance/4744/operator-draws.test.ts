import { describe, expect, it } from 'vitest';
import {
  AC, TIMEOUT, at, centreMean, exportWebBundle, fmt, requireAppleSilicon, show, useBins, usePlayers, useTemp, view3dPicture, type V3,
} from './helpers.ts';

const bins = useBins();
const temp = useTemp();
const play = usePlayers();
const CODES = 12;

async function webAgainstView3d(operator: boolean, n: number): Promise<{ web: V3; view3d: V3; raised: string }> {
  const reference = centreMean(view3dPicture(bins('deep-gpu'), temp(), operator));
  const bundle = exportWebBundle(bins('deep-show'), temp(), operator, n);
  const { tab } = await play(bundle);
  const state = await tab.ready();
  expect(state.ready, `the bundle's player is ready; it shows ${state.player ? 'a player' : 'no <deep-player>'}, notices ${show(state.notices)}, page errors ${show(tab.errors.slice(0, 5))}`).toBe(true);
  const probe = await tab.probeUntil((p) => Number(at(p, 'frames')) >= 1, 60_000);
  expect(String(at(probe, 'backend')), `the player draws on WebGPU: probe() ${show(probe, 600)}`).toMatch(/webgpu/i);
  expect(Number(at(probe, 'frames')), `the player has drawn a frame: probe().frames is ${show(at(probe, 'frames'))}`).toBeGreaterThanOrEqual(1);
  await new Promise((done) => setTimeout(done, 1_000));
  const picture = await tab.canvasPicture();
  expect(picture, 'the page has the player\'s canvas, with a box on screen').not.toBeNull();
  return { web: centreMean(picture!), view3d: reference, raised: `probe().raised ${show(at(probe, 'raised'))}, notices ${show(await tab.notices())}, console ${show(tab.console.slice(-6), 1200)}` };
}

describe(`${AC[1]} a 3D material operator draws in the web player as view3d draws it`, () => {
  it(`${AC[1]} a box whose material names a gpu.material@1 operator with one const@1 step [0.2, 0.6, 0.9] draws on the canvas in Chrome as view3d draws it, not black`, async () => {
    requireAppleSilicon();
    const { web, view3d, raised } = await webAgainstView3d(true, 1);
    expect(view3d[2] > view3d[1] && view3d[1] > view3d[0], `view3d draws the lit box in the operator's colour, blue over green over red: ${fmt(view3d)}`).toBe(true);
    expect(Math.max(...web.map((c, i) => Math.abs(c - view3d[i]!))), `the web canvas's box centre ${fmt(web)} is view3d's ${fmt(view3d)} within ${CODES} codes a channel; ${raised}`).toBeLessThanOrEqual(CODES);
  }, TIMEOUT);

  it(`${AC[1]} the same box with a plain material and no operator draws in the same browser as view3d draws it`, async () => {
    requireAppleSilicon();
    const { web, view3d, raised } = await webAgainstView3d(false, 2);
    expect(view3d[0] > view3d[1] && view3d[1] > view3d[2], `view3d draws the lit box in its own colour, red over green over blue: ${fmt(view3d)}`).toBe(true);
    expect(Math.max(...web.map((c, i) => Math.abs(c - view3d[i]!))), `the web canvas's box centre ${fmt(web)} is view3d's ${fmt(view3d)} within ${CODES} codes a channel; ${raised}`).toBeLessThanOrEqual(CODES);
  }, TIMEOUT);
});
