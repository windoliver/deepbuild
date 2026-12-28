import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  AC, TIMEOUT, answered, assetsOf, canonicalOf, checkCall, coreColor, errorsOf, listOf, objOr, pngAsset, requireGpu, runGpu, runShow, said, sha256, shown,
  sourcePass, stepsNamed, textureAsset, useBin, useDir, writeAsset, type JsonObject,
} from './helpers.ts';
import { SHADE_GLSL, SHADE_INPUT, TEXTURE_LINE, fetchesGlsl, fetchesWgsl, lineCount } from './fixtures.ts';

const gpu = useBin('deep-gpu');
const show = useBin('deep-show');
const dir = useDir();

const SESSION = { id: 'sess-205', thread: 'thread-205', name: 'Test agent: a GLSL pass', process: { pid: 4100, start: 1_000 } };
const PROCESSES: JsonObject[] = [
  { pid: 1, ppid: 0, start: 0 }, { pid: 3000, ppid: 1, start: 100 }, { pid: 3001, ppid: 3000, start: 110 }, { pid: 4100, ppid: 3001, start: 1_000 },
];
const DOC = 'glsl-pass-205';

function putEvidence(evidence: string, bytes: string): string {
  const h = sha256(bytes);
  mkdirSync(join(evidence, h.slice(0, 2)), { recursive: true });
  writeFileSync(join(evidence, h.slice(0, 2), h.slice(2)), bytes);
  return h;
}

describe(`${AC[15]} GLSL textures and the lowered graph's lines`, () => {
  it(`${AC[15]} texture(name, uv) binds only to a declared texture input, and each sample counts against the fetch budget as the WGSL subset's does`, () => {
    requireGpu();
    const out = dir();
    const checker = pngAsset(out, 64, 64, (x, y) => (((x >> 3) + (y >> 3)) % 2 ? [230, 230, 230, 255] : [30, 30, 30, 255]));
    const src = { src: textureAsset(checker) };
    const sources = {
      four: writeAsset(out, fetchesGlsl(4), 'glsl'), shade: writeAsset(out, SHADE_GLSL, 'glsl'),
      g32: writeAsset(out, fetchesGlsl(32), 'glsl'), w32: writeAsset(out, fetchesWgsl(32), 'wgsl'),
      g33: writeAsset(out, fetchesGlsl(33), 'glsl'), w33: writeAsset(out, fetchesWgsl(33), 'wgsl'),
    };
    const assets = { assets: assetsOf(checker, ...Object.values(sources)) };
    const [four, shade, g32, w32, g33, w33] = runGpu(gpu(), out, [
      checkCall(sourcePass('texture-declared', src, sources.four, 'glsl'), assets),
      checkCall(sourcePass('texture-of-a-value', { shade: SHADE_INPUT }, sources.shade, 'glsl'), assets),
      checkCall(sourcePass('fetches-32-glsl', src, sources.g32, 'glsl'), assets),
      checkCall(sourcePass('fetches-32-wgsl', src, sources.w32, 'wgsl'), assets),
      checkCall(sourcePass('fetches-33-glsl', src, sources.g33, 'glsl'), assets),
      checkCall(sourcePass('fetches-33-wgsl', src, sources.w33, 'wgsl'), assets),
    ]).map((r, k) => answered(r, `call ${k}`));

    expect(four!['outcome'], `texture(src, uv) on the declared texture input src checks: ${shown(four!['issues'])}`).toBe('accepted');
    const samples = stepsNamed(canonicalOf(four, 'the declared texture').steps, 'sample@1');
    expect(samples.map((s) => [objOr(s['args'])['tex'], s['line']]), 'texture(src, …) lowers to a sample of src at its line').toContainEqual(['src', TEXTURE_LINE]);
    expect(shade!['outcome'], 'texture(shade, uv), where shade is declared an f32, is refused').toBe('refused');
    expect(errorsOf(shade).filter((i) => said(i, 'shade')), `its error names shade: ${shown(shade!['issues'])}`).not.toEqual([]);
    expect([g32!['outcome'], w32!['outcome']], `32 samples fit a pass's fetch budget in both dialects: ${shown([g32!['issues'] ?? null, w32!['issues'] ?? null])}`).toEqual(['accepted', 'accepted']);
    expect(g32!['estimate_ns'], 'the GLSL loop costs what its WGSL twin costs').toBe(w32!['estimate_ns']);
    expect([errorsOf(g33, 'operator_limit').length > 0, errorsOf(w33, 'operator_limit').length > 0], `33 samples pass the budget with operator_limit in both dialects: ${shown([g33!['issues'] ?? null, w33!['issues'] ?? null])}`).toEqual([true, true]);
  }, TIMEOUT);

  it(`${AC[15]} deep_query returns a GLSL pass's lowered graph with the GLSL line on each step`, () => {
    const evidence = dir();
    const text = fetchesGlsl(4);
    const sha = putEvidence(evidence, text);
    const document: JsonObject = {
      format: 1, id: DOC, profile: 'scene', title: 'A GLSL pass', description: 'A pass written in the GLSL subset, for the #205 acceptance tests.', size: [128, 96], camera: 'cam',
      transport: { span: '2s' }, requires: { modules: { scene3d: '^1', effects: '^1' } }, budget: { class: 'figure' },
      assets: { glow_source: { sha256: sha, license: 'Apache-2.0' } },
      items: {
        cam: { id: 'cam', kind: 'camera@1', name: 'Camera', order: 'a000', params: { projection: 'orthographic', position: [0, 0, 20], target: [0, 0, 0], view_width: 4, near: 0.1, far: 100 } },
        glow: {
          id: 'glow', kind: 'gpu.pass@1', name: 'A GLSL pass', order: 'a001',
          params: { origin: 'composed', about: 'Four samples of the frame, averaged.', inputs: { src: coreColor }, source: { glsl: sha }, outputs: { color: { type: 'vec4' }, blend: 'replace' }, chain: 'effects', order: 'a0', resolution: 'full', cost: { ns_per_px: 50 }, fallback: 'look' },
        },
      },
    };
    const [presented, read] = runShow(show(), {
      evidence, sessions: { [SESSION.id]: { thread: SESSION.thread, name: SESSION.name, process: { ...SESSION.process } } }, processes: PROCESSES,
      panels: { main: { rect: [0, 0, 1280, 720] } }, docs: { [DOC]: { panel: 'main' } },
      calls: [
        { call: 'deep_show', session: SESSION.id, doc: DOC, document, include: ['issues'] },
        { call: 'deep_query', session: SESSION.id, doc: DOC, what: 'operators', items: ['glow'] },
      ],
    });
    expect(presented!['outcome'], `the document with the GLSL pass is presented: ${shown(presented, 1500)}`).toBe('presented');
    const glow = objOr(objOr(read!['operators'])['glow']);
    expect(objOr(glow['source'])['glsl'], `deep_query returns the operator's source beside its lowered graph: ${shown(read, 1500)}`).toBe(sha);
    const all = listOf(objOr(glow['lowered'])['steps']);
    expect(all.length, 'deep_query returns the lowered graph\'s steps').toBeGreaterThan(0);
    const lines = lineCount(text);
    expect(all.filter((s) => !(typeof s['line'] === 'number' && Number.isInteger(s['line']) && s['line'] >= 1 && s['line'] <= lines)).map((s) => shown(s, 200)), `every lowered step names a GLSL line from 1 to ${lines}`).toEqual([]);
    expect(stepsNamed(glow['lowered'], 'sample@1').map((s) => s['line']), `the sample step names line ${TEXTURE_LINE}, where texture(src, …) is written`).toContain(TEXTURE_LINE);
  }, TIMEOUT);
});
