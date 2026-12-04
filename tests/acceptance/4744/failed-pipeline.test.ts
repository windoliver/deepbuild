import { describe, expect, it } from 'vitest';
import {
  AC, BREAK_EVERY_RENDER_PIPELINE, TIMEOUT, at, exportWebBundle, requireAppleSilicon, show, useBins, usePlayers, useTemp, type JsonValue, type Notice,
} from './helpers.ts';

const bins = useBins();
const temp = useTemp();
const play = usePlayers();
const SETTLE_MS = 20_000;

async function shownAfterAFrame(planted: boolean, n: number): Promise<{ notices: Notice[]; raised: JsonValue | undefined; probe: JsonValue; broken: string[] }> {
  const bundle = exportWebBundle(bins('deep-show'), temp(), false, n);
  const { tab } = await play(bundle, planted ? [BREAK_EVERY_RENDER_PIPELINE] : []);
  const state = await tab.ready(planted);
  expect(state.ready || state.notices.length > 0, `the bundle's player is ready or says why not; it shows ${state.player ? 'a player' : 'no <deep-player>'}, notices ${show(state.notices)}, page errors ${show(tab.errors.slice(0, 5))}`).toBe(true);
  const raisedSome = (p: JsonValue): boolean => Array.isArray(at(p, 'raised')) && (at(p, 'raised') as JsonValue[]).length > 0;
  const probe = await tab.probeUntil((p) => Number(at(p, 'frames')) >= 1 && raisedSome(p), SETTLE_MS);
  return { notices: await tab.notices(), raised: at(probe, 'raised'), probe, broken: await tab.brokenPipelines() };
}

describe(`${AC[2]} a pipeline the browser fails to build shows on the page and in probe()`, () => {
  it(`${AC[2]} when Chrome fails to build the player's render pipelines, the page shows a notice and probe().raised names it, instead of a silent black canvas`, async () => {
    requireAppleSilicon();
    const seen = await shownAfterAFrame(true, 3);
    expect(seen.broken.length, 'the planted failure reached the browser: the player asked Chrome for a render pipeline it then failed to build').toBeGreaterThanOrEqual(1);
    expect(seen.notices.length, `the page shows a notice of the pipeline the browser failed to build; notices ${show(seen.notices)}, probe() ${show(seen.probe, 800)}`).toBeGreaterThanOrEqual(1);
    expect(Array.isArray(seen.raised) ? seen.raised.length : 0, `probe().raised names the pipeline the browser failed to build: ${show(seen.raised)}`).toBeGreaterThanOrEqual(1);
  }, TIMEOUT);

  it(`${AC[2]} the planted twin: the same bundle with every pipeline built shows no notice and raises nothing`, async () => {
    requireAppleSilicon();
    const seen = await shownAfterAFrame(false, 4);
    expect([/webgpu/i.test(String(at(seen.probe, 'backend'))), Number(at(seen.probe, 'frames')) >= 1], `the player has drawn a frame on WebGPU: ${show(seen.probe, 600)}`).toEqual([true, true]);
    expect({ notices: seen.notices, raised: seen.raised }, 'nothing failed, so the page shows no notice and probe().raised is empty').toEqual({ notices: [], raised: [] });
  }, TIMEOUT);
});
