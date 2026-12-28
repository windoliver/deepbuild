import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { describe, expect, it } from 'vitest';
import {
  DEEP_GPU, DEEP_GPU_SPIKE, LOOK, RENDER, answers, arr, drawLine, fixturePath, gateDoc, gpuReplies, isBlank, layersCall, needsMac, obj,
  outPng, readDrawn, readLayers, spikeArgs, str, useBuilds, useDir, within, type Image, type JsonObject,
} from '../385/helpers.ts';
import { judgeRecord, recordLike, renderer2dOf, rendererJson, shippedSpikeRecords, type Renderer2d } from './helpers.ts';

const builds = useBuilds([DEEP_GPU, DEEP_GPU_SPIKE, RENDER]);
const dir = useDir('deep-385-redraft-4368-gate-');
const SHAPES = ['rounded', 'opacity', 'multistop'] as const;
const MASKS = ['alpha', 'luminance', 'feather'] as const;
const CASES = [...SHAPES, ...MASKS];

const gateCalls = (): JsonObject[] => [{ call: 'vello_gpu' }, { call: 'renderer2d' }, ...CASES.map((k) => layersCall(gateDoc(k).doc, LOOK, ['gpu_layer']))];

const imageOf = (side: unknown): Image | null => (side !== null && typeof side === 'object' && 'image' in side ? (side as { image: Image }).image : null);

function gateProblems(out: string, replies: JsonObject[], want: boolean, renderer: Renderer2d): string[] {
  const p: string[] = [];
  const [gate, r2d, ...cases] = replies;
  if (!isDeepStrictEqual(gate!['renderer'], rendererJson(renderer))) p.push(`the vello_gpu call names ${JSON.stringify(gate!['renderer'])}, not ${renderer.name} ${renderer.version}`);
  if (!isDeepStrictEqual(r2d!['renderer'], rendererJson(renderer))) p.push(`the renderer2d call names ${JSON.stringify(r2d!['renderer'])}, not ${renderer.name} ${renderer.version}`);
  if (gate!['enabled'] !== want) p.push(`the 2D renderer is ${gate!['enabled'] ? 'on' : 'off'} though its spike record says ${want ? 'PASS' : 'not PASS'}`);
  if (gate!['mask_layers'] !== true) p.push(`the vello_gpu call reports mask_layers ${JSON.stringify(gate!['mask_layers'])}, not true`);
  if (r2d!['mask_layers'] !== true) p.push(`the renderer2d call reports mask_layers ${JSON.stringify(r2d!['mask_layers'])}, not true`);
  for (const [i, k] of CASES.entries()) {
    const { item } = gateDoc(k);
    const main = readLayers(out, cases[i]!, k).get('main');
    if (!main) { p.push(`${k}: no layer main in the reply`); continue; }
    const gpu = imageOf(main.drawn.gpu_layer);
    if (want) {
      if (main.path !== 'gpu_layer') p.push(`${k}: the live view's path is ${JSON.stringify(main.path)}, not gpu_layer, though the 2D renderer is on`);
      if (!gpu) p.push(`${k}: the GPU layer refused to draw the layer: ${JSON.stringify(main.drawn.gpu_layer)}`);
      else if (isBlank(gpu)) p.push(`${k}: the GPU layer drew a blank layer`);
    } else {
      if (main.path === 'gpu_layer' || main.path === 'gpui') p.push(`${k}: the live view draws it on ${String(main.path)} though the spike did not pass`);
      else if (!isDeepStrictEqual(main.path, { ok: false, code: 'module_missing', path: `items/${item}` })) p.push(`${k}: the live view's refusal is ${JSON.stringify(main.path)}, not module_missing naming items/${item}`);
      if (gpu) p.push(`${k}: the GPU layer drew the layer when asked, though the spike did not pass`);
    }
  }
  return p;
}

function shippedRenderer(): { renderer: Renderer2d; record: JsonObject; replies: JsonObject[]; out: string } {
  const out = dir();
  const replies = gpuReplies(builds.bin(DEEP_GPU), out, gateCalls());
  const renderer = renderer2dOf(replies[1]!, 'renderer2d');
  const record = obj(replies[0]!['spike'], 'vello_gpu: the spike record in force');
  return { renderer, record, replies, out };
}

describe('C5 redrafted for #4368: the 2D strip renderer draws only after its spike passes, alpha, luminance and feathered masks with it; goldens and snapshots stay Vello CPU', () => {
  it('C5 the shipped spike record names the 2D strip renderer, holds five runs of at least 300 frames each within its budget_ms, and the renderer is on exactly when it passes, drawing shape and alpha, luminance and feathered masks on the GPU layer', () => {
    needsMac();
    const { renderer, record, replies, out } = shippedRenderer();
    const shipped = shippedSpikeRecords();
    expect(shipped.length, 'crates/deep-marks-render/spike/ ships a spike record').toBeGreaterThan(0);
    expect(shipped.some((s) => isDeepStrictEqual(s, record)), 'the record in force is a shipped one').toBe(true);
    const judged = judgeRecord(record, renderer, 'the shipped spike record');
    console.log(`the shipped spike's p95 handoff per run: ${judged.p95s.map((v) => v.toFixed(3)).join(', ')} ms against ${judged.budget} ms → ${judged.verdict}`);
    expect(judged.problems, 'the record is the renderer\'s, five runs of at least 300 frames, with the design\'s budget').toEqual([]);
    expect(gateProblems(out, replies, judged.passes, renderer), 'the gate follows the record').toEqual([]);
    expect(judged.verdict, 'the spike shows the second 2D handoff within its budget, so R2 draws on the 2D strip renderer').toBe('PASS');
    for (const [i, s] of shipped.entries()) {
      const each = judgeRecord(s, renderer, `shipped spike record ${i}`);
      expect([each.problems, each.verdict], `shipped spike record ${i} names ${renderer.name} ${renderer.version}, holds five runs of at least 300 frames, each p95 within its budget_ms`).toEqual([[], 'PASS']);
    }
  }, 1_800_000);

  it('C5 with a record over budget the 2D strip renderer is off and every such layer, masks included, is refused module_missing; with one under budget it draws them; the planted program that ignores the record fails', () => {
    needsMac();
    const { renderer, record } = shippedRenderer();
    const d = dir();
    const overRecord = recordLike(record, 1.4, renderer);
    const underRecord = recordLike(record, 0.6, renderer);
    expect(judgeRecord(overRecord, renderer, 'over').verdict, 'the over-budget record is judged FAIL').toBe('FAIL');
    expect(judgeRecord(underRecord, renderer, 'under').passes, 'the under-budget record is judged PASS').toBe(true);
    const overFile = join(d, 'over.json'); const underFile = join(d, 'under.json');
    writeFileSync(overFile, JSON.stringify(overRecord));
    writeFileSync(underFile, JSON.stringify(underRecord));
    const bin = builds.bin(DEEP_GPU_SPIKE);
    const runIn = (name: string, args: string[]): { out: string; replies: JsonObject[] } => {
      const out = join(d, name);
      mkdirSync(out);
      return { out, replies: gpuReplies(bin, out, gateCalls(), args) };
    };
    const over = runIn('over', spikeArgs(overFile));
    expect(gateProblems(over.out, over.replies, false, renderer), 'over budget: the 2D strip renderer off').toEqual([]);
    const under = runIn('under', spikeArgs(underFile));
    expect(gateProblems(under.out, under.replies, true, renderer), 'under budget: the 2D strip renderer on').toEqual([]);
    const planted = runIn('planted', [...spikeArgs(overFile), '--planted', 'ignores_spike']);
    const found = gateProblems(planted.out, planted.replies, false, renderer);
    expect(found.some((s) => /^rounded: the live view draws it on gpu_layer though the spike did not pass/.test(s)), `the program that ignores the record fails, naming the layer it drew: ${JSON.stringify(found)}`).toBe(true);
    expect(found.some((s) => /^feather: the live view draws it on gpu_layer though the spike did not pass/.test(s)), `the program that ignores the record fails on the feathered mask too: ${JSON.stringify(found)}`).toBe(true);
  }, 1_800_000);

  it('C5 goldens and render-back snapshots of a layer the 2D strip renderer can draw are Vello CPU\'s pixels, whether the spike passed or not', () => {
    needsMac();
    const { renderer, record } = shippedRenderer();
    const d = dir();
    const scene = fixturePath('parity/gpu/vello-gate.scene');
    const doc = JSON.parse(readFileSync(fixturePath('parity/gpu/vello-gate/rounded.json'), 'utf8')) as JsonObject;
    const look = JSON.parse(readFileSync(fixturePath('parity/gpu/vello-gate/look.json'), 'utf8')) as JsonObject;
    const line = drawLine(d, doc, look);
    const golden = readDrawn(line, answers(builds.bin(RENDER), ['raster'], [line])[0]!, 'the golden');
    expect(golden.report['renderer'], 'the golden is Vello CPU, f32, scalar').toMatchObject({ name: 'vello_cpu', pipeline: 'f32', simd: 'scalar' });
    const [ref] = gpuReplies(builds.bin(DEEP_GPU), d, [layersCall(doc, look, ['vello_cpu'])]);
    const vello = imageOf(readLayers(d, ref!, 'rounded').get('main')?.drawn.vello_cpu);
    expect(vello, 'Vello CPU drew the layer').not.toBeNull();
    for (const share of [1.4, 0.6]) {
      const file = join(d, `record-${share}.json`);
      writeFileSync(file, JSON.stringify(recordLike(record, share, renderer)));
      const [snap] = gpuReplies(builds.bin(DEEP_GPU_SPIKE), d, [{ call: 'snapshot', scene, case: 'rounded' }], ['--headless', ...spikeArgs(file)]);
      const snapshot = obj(snap!['record'], `the snapshot (spike at ${share} of budget)`);
      const layers = arr(snapshot['layers'], 'the snapshot\'s layers').map((v) => obj(v, 'layer'));
      expect(layers.map((l) => l['layer']), 'the snapshot has the layer main').toEqual(['main']);
      const image = outPng(d, str(layers[0]!['png'], 'png'), `the snapshot's layer (spike at ${share} of budget)`);
      const same = within(image, vello!, 0);
      expect(same.share, `the snapshot's layer is Vello CPU's pixels with the spike at ${share} of budget; first difference (${same.worst?.x}, ${same.worst?.y})`).toBe(1);
    }
  }, 1_800_000);
});
