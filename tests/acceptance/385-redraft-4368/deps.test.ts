import { spawnSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';
import { CARGO_ENV, DEEP_GPU, REPO, gpuReplies, lockedVersions, needsMac, obj, useBuilds, useDir } from '../385/helpers.ts';
import { VELLO_GPU_CRATES, renderer2dOf, rendererJson, shaderProblems, shippedSpikeRecords } from './helpers.ts';

const builds = useBuilds([DEEP_GPU]);
const dir = useDir('deep-385-redraft-4368-deps-');
const PRODUCTION = ['deep-app', 'deep-show', 'deep-marks-render', 'deep-gpu-layer', 'deep-groups-render'];
const COMPUTE = ['vello', 'vello_encoding', 'vello_shaders'];

function tree(args: string[]): string[] {
  const run = spawnSync('cargo', ['tree', '--locked', '--prefix', 'none', ...args], { cwd: REPO, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, env: CARGO_ENV });
  expect(run.status, `cargo tree ${args.join(' ')} ran: ${run.stderr.slice(-2000)}`).toBe(0);
  return run.stdout.split('\n').filter((l) => l.trim() !== '');
}

const packagesIn = (lines: string[]): Map<string, Set<string>> => {
  const out = new Map<string, Set<string>>();
  for (const l of lines) {
    const m = /^([A-Za-z0-9_-]+) v(\S+)/.exec(l.trim());
    if (m) out.set(m[1]!, (out.get(m[1]!) ?? new Set()).add(m[2]!));
  }
  return out;
};

const namedIn = (lines: string[], names: string[]): string[] => [...packagesIn(lines).entries()].filter(([n]) => names.includes(n)).map(([n, v]) => `${n} ${[...v].join(', ')}`);

describe('C7 redrafted for #4368: the canvas links no Vello GPU and never Vello\'s compute renderer, so the spike measures the 2D strip renderer the decision names', () => {
  it('C7 on the dependency tree: no production package links vello_gpu or vello_gpu_shaders, nothing links Vello\'s compute renderer, and Cargo.lock holds none of them', () => {
    expect(namedIn(['deep-gpu-layer v0.0.0 (/x)', 'vello_gpu v0.3.0', 'vello_gpu_shaders v0.3.0', 'vello_cpu v0.3.0'], VELLO_GPU_CRATES), 'the check finds Vello GPU in a tree that holds it').toEqual(['vello_gpu 0.3.0', 'vello_gpu_shaders 0.3.0']);
    for (const crate of PRODUCTION) {
      const lines = tree(['-p', crate, '-e', 'normal,build']);
      expect(packagesIn(lines).has(crate), `cargo tree -p ${crate} lists ${crate}`).toBe(true);
      expect(namedIn(lines, VELLO_GPU_CRATES), `${crate} links no Vello GPU in its normal and build dependencies`).toEqual([]);
    }
    expect(namedIn(tree(['--workspace', '-e', 'normal,build,dev']), COMPUTE), 'no workspace package links Vello\'s compute renderer').toEqual([]);
    for (const name of [...VELLO_GPU_CRATES, ...COMPUTE]) expect(lockedVersions(name), `Cargo.lock holds no ${name}`).toEqual([]);
  }, 1_800_000);

  it('C7 the spike measures the renderer the decision names: renderer2d and the vello_gpu call name the 2D strip renderer, with mask layers and repo-relative WGSL shaders, and the shipped spike record names it too', () => {
    needsMac();
    const [gate, r2d] = gpuReplies(builds.bin(DEEP_GPU), dir(), [{ call: 'vello_gpu' }, { call: 'renderer2d' }]);
    const renderer = renderer2dOf(r2d!, 'renderer2d');
    expect(r2d!['mask_layers'], 'renderer2d: the 2D strip renderer draws mask layers').toBe(true);
    expect(shaderProblems(r2d!['shaders']), 'renderer2d: every shader is a repo-relative .wgsl file in the checkout').toEqual([]);
    expect(obj(gate!['renderer'], 'vello_gpu: renderer'), 'the live 2D path is the renderer renderer2d names').toEqual(rendererJson(renderer));
    expect(obj(obj(gate!['spike'], 'vello_gpu: spike')['renderer'], 'the spike record in force: renderer'), 'the spike in force measured it').toEqual(rendererJson(renderer));
    const shipped = shippedSpikeRecords();
    expect(shipped.length, 'crates/deep-marks-render/spike/ ships a spike record').toBeGreaterThan(0);
    for (const [i, s] of shipped.entries()) expect(s['renderer'], `shipped spike record ${i} measured the renderer renderer2d names`).toEqual(rendererJson(renderer));
  }, 1_800_000);
});
