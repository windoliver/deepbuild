import { readdirSync, readFileSync, existsSync } from 'node:fs';
import { basename, join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';
import { DEEP_GPU, REPO, arr, gpuReplies, needsMac, platformShaderForks, str, useBuilds, useDir } from './helpers.ts';

const builds = useBuilds([DEEP_GPU]);
const dir = useDir('deep-4368-shaders-');
const PLATFORM_NAME = /(?:^|[._-])(metal|msl|vulkan|vk|spirv|dx12|d3d12|hlsl|macos|apple|linux|windows|win)(?:[._-]|$)/i;

function rustSources(root: string): { path: string; text: string }[] {
  const out: { path: string; text: string }[] = [];
  const walk = (d: string): void => {
    for (const e of readdirSync(d, { withFileTypes: true })) {
      if (e.name === 'target' || e.name.startsWith('.')) continue;
      const p = join(d, e.name);
      if (e.isDirectory()) walk(p);
      else if (e.name.endsWith('.rs')) out.push({ path: relative(REPO, p), text: readFileSync(p, 'utf8') });
    }
  };
  walk(root);
  return out;
}

describe('C5 one set of WGSL pipelines for every platform, with no platform-specific shader forks', () => {
  it('C5 the fork check finds a WGSL source chosen under cfg(target_os) and passes one that is not', () => {
    const forked = { path: 'x.rs', text: '#[cfg(target_os = "macos")]\nconst MASK: &str = include_str!("mask.wgsl");\n#[cfg(not(target_os = "macos"))]\nconst MASK: &str = include_str!("mask_vk.wgsl");\n' };
    const plain = { path: 'y.rs', text: 'const MASK: &str = include_str!("mask.wgsl");\n' };
    expect(platformShaderForks([forked]).length).toBe(2);
    expect(platformShaderForks([plain])).toEqual([]);
  });

  it('C5 every WGSL source renderer2d lists exists, carries no platform in its name, and no Rust source picks it per platform', () => {
    needsMac();
    const [reply] = gpuReplies(builds.bin(DEEP_GPU), dir(), [{ call: 'renderer2d' }]);
    const shaders = arr(reply!['shaders'], 'renderer2d: shaders').map((s, i) => str(s, `shaders[${i}]`));
    expect(shaders.length, 'the unified 2D renderer names its WGSL sources').toBeGreaterThan(0);
    const missing = shaders.filter((s) => !s.endsWith('.wgsl') || !existsSync(join(REPO, s)));
    expect(missing, 'each is a .wgsl file in the checkout').toEqual([]);
    expect(shaders.filter((s) => PLATFORM_NAME.test(basename(s, '.wgsl'))), 'no shader is named for a platform').toEqual([]);
    const names = new Set(shaders.map((s) => basename(s)));
    const users = rustSources(join(REPO, 'crates')).filter((f) => [...names].some((n) => f.text.includes(n)));
    expect(platformShaderForks(users), 'no WGSL source is chosen under a platform cfg').toEqual([]);
  }, 1_800_000);
});
