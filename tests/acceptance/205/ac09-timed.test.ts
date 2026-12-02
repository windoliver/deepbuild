import { describe, expect, it } from 'vitest';
import {
  AC, LOOK, TIMEOUT, WRITER, answered, asItem, assetsOf, box, canonicalOf, checkCall, clone, graphOf, inconclusive, judgeAll, listOf, loadNow, objOr, ortho,
  requireGpu, runGpu, runShow, sceneDoc, settle, shown, sourcePass, timingProblem, unlit, useBin, useDir, writeAsset, writeJson, DARK_SKY,
  type JsonObject, type Load,
} from './helpers.ts';
import { AS_WRITTEN_WGSL, longWgsl } from './fixtures.ts';
import { bulkManifest, writePack } from './packs.ts';

const gpu = useBin('deep-gpu');
const show = useBin('deep-show');
const dir = useDir();
const FRAMES = 120;

function payload(doc: JsonObject): JsonObject {
  const out = clone(doc);
  delete out['id'];
  delete out['layers'];
  for (const item of Object.values(objOr(out['items']))) delete (item as JsonObject)['layer'];
  return out;
}
function movingFigure(id: string, op: JsonObject): JsonObject {
  return sceneDoc(id, [640, 360], { cam: ortho(640, 64), sky: DARK_SKY, m: unlit([0.8, 0.5, 0.2]), b: box([2, 2, 0.2], [0, 0, 0], { material: 'm' }), shade: asItem(op) }, {
    channels: { slide: { target: 'items/b/at/pos/0', type: 'f32', keys: { k0: { t: '0s', value: -3, interp: 'linear' }, k1: { t: '2s', value: 3, interp: 'linear' } } } },
  });
}
function passMs(reply: JsonObject | undefined, what: string): number {
  const r = answered(reply, what);
  const spans = listOf(r['frames']).filter((f) => typeof f['frame'] === 'number' && f['frame'] > 3)
    .flatMap((f) => listOf(f['passes']).filter((p) => p['operator'] === 'shade').map((p) => ((p['end_ns'] as number) - (p['start_ns'] as number)) / 1e6));
  expect(spans.length, `${what}: the pass is timed at every frame from 4 on: ${shown(r, 600)}`).toBeGreaterThan(FRAMES / 2);
  spans.sort((a, b) => a - b);
  return spans[Math.floor(spans.length / 2)]!;
}

describe(`${AC[9]} the subset's budgets, timed on the reference Mac`, () => {
  it(`${AC[9]} parsing and lowering a 300-line source takes under 2 ms off the UI thread, a pack of 50 graphs and 50 step functions checks in under 1 s, and a subset operator's GPU time per frame is its hand-written graph's within 2%`, () => {
    requireGpu();
    const problem = timingProblem();
    if (problem) inconclusive(`these times count only on a reference Mac at rest: ${problem}`);
    const lowerRuns: number[] = []; const packRuns: number[] = []; const ratioRuns: number[] = []; const loads: Load[] = [];
    for (let run = 0; run < 6; run++) {
      const out = dir();
      const start = loadNow();
      const long = writeAsset(out, longWgsl(run), 'wgsl');
      const lowered = answered(runGpu(gpu(), out, [checkCall(sourcePass('long-source', {}, long), { assets: assetsOf(long) })])[0], `run ${run}: the 300-line source`);
      const installed = runShow(show(), { evidence: dir(), packs: [], calls: [{ call: 'install_pack', id: 'deepbuild/bulk', dir: writePack(out, 'bulk-1.0.0', bulkManifest()) }] })[0]!;
      const source = writeAsset(out, AS_WRITTEN_WGSL, 'wgsl');
      const op = sourcePass('shade', {}, source, 'wgsl', { cost: { ns_per_px: 0.5 } });
      const checked = answered(runGpu(gpu(), out, [checkCall(op, { assets: assetsOf(source) })])[0], `run ${run}: the subset operator`);
      const byHand = graphOf(canonicalOf(checked, 'the subset operator'), op);
      const live = (o: JsonObject, name: string): JsonObject => ({
        call: 'live', look: LOOK, fps: 60, frames: FRAMES, report: ['passes'],
        sessions: [{ session: 's', writer: WRITER, doc: writeJson(out, `${name}.json`, payload(movingFigure(`${name}-205`, o))), size: [640, 360] }],
      });
      const [fromSource] = runGpu(gpu(), out, [{ ...live(op, 'from-source'), assets: assetsOf(source) }]);
      const [fromGraph] = runGpu(gpu(), out, [live(byHand, 'by-hand')]);
      const end = loadNow();
      const timing = objOr(lowered['timing']);
      expect(timing['lower_thread'], `run ${run}: lowered off the UI thread`).not.toBe(timing['ui_thread']);
      expect(installed['outcome'], `run ${run}: bulk@1 is admitted: ${shown(installed['issues'] ?? null)}`).toBe('installed');
      if (run === 0) continue;
      lowerRuns.push(timing['lower_ms'] as number);
      packRuns.push(installed['check_ms'] as number);
      ratioRuns.push(Math.abs(passMs(fromSource, 'the subset operator') / passMs(fromGraph, 'its hand-written graph') - 1));
      loads.push({ start, end });
    }
    settle(`${AC[9]} parsing and lowering 300 lines, ms`, judgeAll(2, [{ name: 'lower_ms', runs: lowerRuns }], loads));
    settle(`${AC[9]} the pack check of 50 graphs and 50 functions, ms`, judgeAll(1000, [{ name: 'pack_check_ms', runs: packRuns }], loads));
    settle(`${AC[9]} the subset operator's GPU time against its hand-written graph's`, judgeAll(0.02, [{ name: 'gpu_time_ratio', runs: ratioRuns }], loads));
  }, TIMEOUT);
});
