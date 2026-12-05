import { describe, expect, it } from 'vitest';
import { DEEP_GPU, LOOK, arr, gpuReplies, inconclusive, judge, loadProblem, num, obj, p95, referenceMacProblem, spikeDoc, useBuilds, useDir } from '../385/helpers.ts';
import { HANDOFF_BUDGET_MS, renderer2dOf, rendererJson, type Renderer2d } from './helpers.ts';

const builds = useBuilds([DEEP_GPU]);
const dir = useDir('deep-385-redraft-4368-spike-');
const FRAMES = 600;

function spikeRun(): { renderer: Renderer2d; p95: number } {
  const [r2d, reply] = gpuReplies(builds.bin(DEEP_GPU), dir(), [{ call: 'renderer2d' }, { call: 'spike2d', doc: spikeDoc(), look: LOOK, frames: FRAMES }]);
  const renderer = renderer2dOf(r2d!, 'renderer2d');
  expect(obj(reply!['renderer'], 'spike2d: renderer'), 'the spike measures the 2D strip renderer renderer2d names').toEqual(rendererJson(renderer));
  expect(reply!['size'], 'at 1936 × 1584').toEqual([1936, 1584]);
  const frames = arr(reply!['frames'], 'spike2d: frames').map((f, i) => num(obj(f, `frame ${i}`)['handoff_ms'], `frame ${i}: handoff_ms`));
  expect(frames.length, 'every frame of the run is reported').toBe(FRAMES);
  return { renderer, p95: p95(frames) };
}

describe('C5 redrafted for #4368: the spike, a second 2D handoff under 1 ms a frame on the 2D strip renderer, on the reference Mac', () => {
  it('C5 five runs of 600 frames of the 2D strip renderer through its own surface: each p95 handoff within 1 ms', () => {
    const why = referenceMacProblem() ?? loadProblem();
    if (why) inconclusive(`the spike's handoff budget counts on a quiet reference Mac only (${why})`);
    const warm = spikeRun();
    const runs = [...Array(5).keys()].map(() => spikeRun());
    for (const r of runs) expect(r.renderer, 'every run measures the same renderer').toEqual(warm.renderer);
    const p95s = runs.map((r) => r.p95);
    const verdict = judge(p95s, HANDOFF_BUDGET_MS);
    const shown = `${warm.renderer.name} ${warm.renderer.version} p95 handoff per run: ${p95s.map((r) => r.toFixed(3)).join(', ')} ms against ${HANDOFF_BUDGET_MS} ms`;
    console.log(shown);
    if (verdict === 'INCONCLUSIVE') inconclusive(shown);
    expect(verdict, shown).toBe('PASS');
  }, 3_600_000);
});
