import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { REPO } from './helpers.ts';

const PLANTED_FILE = 'crates/planted-4632/src/lib.rs';

const DESCRIPTOR = [
  'fn descriptor() -> wgpu::TextureDescriptor<\'static> {',
  '    wgpu::TextureDescriptor {',
  '        label: Some("planted 4632"),',
  '        size: wgpu::Extent3d { width: 4, height: 4, depth_or_array_layers: 1 },',
  '        mip_level_count: 1,',
  '        sample_count: 1,',
  '        dimension: wgpu::TextureDimension::D2,',
  '        format: wgpu::TextureFormat::Rgba8Unorm,',
  '        usage: wgpu::TextureUsages::TEXTURE_BINDING,',
  '        view_formats: &[],',
  '    }',
  '}',
];

const AROUND = [
  'pub fn made_around_the_count(device: &deep_gpu::device::Device) -> wgpu::Texture {',
  '    let raw: &wgpu::Device = &device.device;',
  '    raw.create_texture(&descriptor())',
  '}',
  '',
  ...DESCRIPTOR,
];
const AROUND_LINES = [2, 3];

const COUNTED = [
  'pub fn made_through_the_count(device: &deep_gpu::device::Device) -> wgpu::Texture {',
  '    device.device.create_texture(&descriptor())',
  '}',
  '',
  ...DESCRIPTOR,
];

const scratch: string[] = [];
afterAll(() => { for (const dir of scratch) rmSync(dir, { recursive: true, force: true }); });

function checkoutWith(source: string[]): string {
  const root = mkdtempSync(join(tmpdir(), 'deep-4632-root-'));
  scratch.push(root);
  mkdirSync(join(root, 'crates', 'planted-4632', 'src'), { recursive: true });
  writeFileSync(join(root, PLANTED_FILE), `${source.join('\n')}\n`);
  writeFileSync(join(root, 'crates', 'planted-4632', 'Cargo.toml'), [
    '[package]', 'name = "planted-4632"', 'version = "0.0.0"', 'edition = "2021"', 'publish = false', '',
    '[workspace]', '',
    '[dependencies]',
    `deep-gpu = { path = ${JSON.stringify(join(REPO, 'crates', 'deep-gpu'))} }`,
    'wgpu = { version = "30", default-features = false, features = ["std", "wgsl", "noop", "parking_lot"] }', '',
  ].join('\n'));
  copyFileSync(join(REPO, 'Cargo.lock'), join(root, 'crates', 'planted-4632', 'Cargo.lock'));
  return root;
}

function lintLaneScripts(): string[] {
  const lanes = readFileSync(join(REPO, 'scripts', 'lanes.mjs'), 'utf8');
  const line = lanes.split('\n').find((l) => l.includes("name: 'lint'"));
  expect(line, 'scripts/lanes.mjs has a lint lane').toBeDefined();
  return [...new Set([...line!.matchAll(/'scripts\/([\w.-]+\.mjs)'/g)].map((m) => m[1]!))]
    .filter((s) => /create_texture|create_sampler/.test(readFileSync(join(REPO, 'scripts', s), 'utf8')));
}

interface Said { by: string; status: number | null; text: string }

function lintsOn(root: string): Said[] {
  return lintLaneScripts().map((script) => {
    const r = spawnSync(process.execPath, [join(REPO, 'scripts', script), '--root', root], { cwd: REPO, encoding: 'utf8', timeout: 600_000 });
    return { by: `scripts/${script}`, status: r.status, text: `${r.stdout ?? ''}${r.stderr ?? ''}` };
  });
}

function compiles(root: string): Said {
  const crate = join(root, 'crates', 'planted-4632');
  const r = spawnSync('cargo', ['check', '--offline', '--quiet'], {
    cwd: crate, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, timeout: 3_000_000,
    env: { ...process.env, CARGO_TARGET_DIR: process.env['CARGO_TARGET_DIR'] ?? join(REPO, 'target', 'acceptance-4632') },
  });
  return { by: 'cargo check', status: r.status, text: `${r.error?.message ?? ''}${r.stdout ?? ''}${r.stderr ?? ''}` };
}

const namesPlantedLine = (text: string, file: string): boolean =>
  AROUND_LINES.some((n) => new RegExp(`${file.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')}:${n}\\b`).test(text));

describe('AC4 no call makes a texture around the count', () => {
  it('AC4 a texture made on wgpu\'s own device around the count fails the lint lane or doesn\'t compile, naming the file and the line', () => {
    const root = checkoutWith(AROUND);
    const caught = lintsOn(root).filter((s) => s.status !== 0 && namesPlantedLine(s.text, PLANTED_FILE));
    if (caught.length > 0) return;
    const built = compiles(root);
    expect(built.status, `no lint-lane script named ${PLANTED_FILE} with a line of ${AROUND_LINES.join(' or ')}, so it must not compile; cargo check said: ${built.text.slice(0, 3000)}`).not.toBe(0);
    expect(namesPlantedLine(built.text, 'src/lib.rs'), `cargo check names src/lib.rs at line ${AROUND_LINES.join(' or ')}: ${built.text.slice(0, 3000)}`).toBe(true);
  }, 3_600_000);

  it('AC4 the same texture made through the count compiles and no lint-lane script names it', () => {
    const root = checkoutWith(COUNTED);
    const named = lintsOn(root).filter((s) => s.text.includes(PLANTED_FILE));
    expect(named.map((s) => `${s.by}: ${s.text.slice(0, 600)}`), 'no lint names a counted texture').toEqual([]);
    const built = compiles(root);
    expect(built.status, `a counted texture compiles: ${built.text.slice(0, 3000)}`).toBe(0);
  }, 3_600_000);
});
