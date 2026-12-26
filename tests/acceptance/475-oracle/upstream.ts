import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, expect } from 'vitest';
import { TIMEOUT, blocked, type Plane } from '../475/helpers.ts';
import type { Box, OrthoView } from '../475/reference.ts';

const APPS = '/Applications';
const SCENE_FILE_EXTENSION = 'blend';
const SCRIPT = join(dirname(fileURLToPath(import.meta.url)), 'upstream_ao.py');
const RENDER_LIMIT_MS = 1_800_000;

const tilde = (text: string): string => text.split(homedir()).join('~').split(tmpdir()).join('<tmp>');

interface BundleInfo { CFBundleExecutable?: unknown; CFBundleDocumentTypes?: { CFBundleTypeExtensions?: unknown[] }[] }
function upstreamRendererBinary(): string | null {
  if (!existsSync(APPS)) return null;
  for (const app of readdirSync(APPS).filter((name) => name.endsWith('.app')).sort()) {
    const plist = join(APPS, app, 'Contents', 'Info.plist');
    if (!existsSync(plist)) continue;
    const read = spawnSync('plutil', ['-convert', 'json', '-o', '-', plist], { encoding: 'utf8' });
    if (read.status !== 0) continue;
    const info = JSON.parse(read.stdout) as BundleInfo;
    const opensScenes = (info.CFBundleDocumentTypes ?? []).some((type) => (type.CFBundleTypeExtensions ?? []).includes(SCENE_FILE_EXTENSION));
    const binary = typeof info.CFBundleExecutable === 'string' ? join(APPS, app, 'Contents', 'MacOS', info.CFBundleExecutable) : '';
    if (opensScenes && existsSync(binary)) return binary;
  }
  return null;
}

export interface OcclusionJob { reach: number; floor: number; box: Box; view: OrthoView; height: number; band: [number, number]; samples: number; aoSamples: number }
interface Meta { engine?: unknown; device?: unknown; samples?: unknown; size?: unknown }
interface Rendered { plane?: Buffer; blocked?: string; error?: string; meta?: Meta }

export function useUpstreamOcclusion(job: OcclusionJob): () => Plane {
  let dir = '';
  let rendered: Rendered = {};
  beforeAll(() => {
    const binary = upstreamRendererBinary();
    if (!binary) {
      rendered = { blocked: `no app in ${APPS} opens the upstream renderer's scene files, so its CPU reference for ambient occlusion can't be rendered; install the upstream renderer's macOS release in ${APPS}` };
      return;
    }
    dir = mkdtempSync(join(tmpdir(), 'deep-475-oracle-'));
    const out = join(dir, 'occlusion.f32');
    const spec = join(dir, 'job.json');
    writeFileSync(spec, JSON.stringify({
      reach: job.reach, floor: job.floor, box: job.box, view: { ...job.view, height: job.height }, band: job.band,
      samples: job.samples, ao_samples: job.aoSamples, seed: 475, exr: join(dir, 'occlusion.exr'), out,
    }));
    const run = spawnSync(binary, ['--background', '--factory-startup', '--python-exit-code', '1', '--python', SCRIPT, '--', spec], {
      encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, timeout: RENDER_LIMIT_MS, killSignal: 'SIGKILL',
    });
    if (run.status !== 0 || !existsSync(out)) {
      rendered = { error: `the upstream renderer exited ${run.status ?? run.signal ?? run.error?.message}: ${tilde(`${run.stdout ?? ''}\n${run.stderr ?? ''}`).slice(-3000)}` };
      return;
    }
    rendered = { plane: readFileSync(out), meta: JSON.parse(readFileSync(`${out}.json`, 'utf8')) as Meta };
  }, TIMEOUT);
  afterAll(() => { if (dir) rmSync(dir, { recursive: true, force: true }); dir = ''; });
  return () => {
    if (rendered.blocked) blocked(rendered.blocked);
    expect(rendered.error ?? '', 'the upstream renderer renders the reference').toBe('');
    expect(rendered.meta, 'the upstream renderer drew on its CPU device at the samples asked, over the whole frame').toEqual({ device: 'CPU', samples: job.samples, size: job.view.size, engine: expect.any(String) });
    const [width, height] = job.view.size;
    const file = rendered.plane!;
    expect(file.length, `the reference holds ${width} × ${height} f32 values`).toBe(width * height * 4);
    return { width, height, at: (x, y) => file.readFloatLE((y * width + x) * 4) };
  };
}
