import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, expect } from 'vitest';
import { AC, LOOK, REPO, arr, blocked, isObject, localDoc, mapName, mb, notReference, obj, shown, tilde, type JsonObject, type JsonValue, type LocalKind } from '../2888/helpers.ts';

export { AC, localDoc, mapName, mb, type LocalKind };

const HERE = dirname(fileURLToPath(import.meta.url));

export const LOCAL_PIXELS: [number, number] = [256, 160];
export const LOCAL_SIDE = 512;
export const CASCADE_SIDE = 2048;
export const CASCADES = 4;
export const LEAST_DEPTH_BYTES = 2;
export const layersOf = (kind: LocalKind): number => (kind === 'point' ? 6 : 1);

const PROBE = join(REPO, 'target', 'acceptance-2888-redraft-probe');
const CARGO_TOML = `[package]
name = "acceptance-2888-redraft-probe"
version = "0.0.0"
edition = "2021"
publish = false

[workspace]

[dependencies]
deep-canvas-scene3d = { path = "../../../crates/deep-canvas-scene3d" }
deep-gpu = { path = "../../../crates/deep-gpu" }
deep-scene3d-render = { path = "../../../crates/deep-scene3d-render" }
serde_json = "1"
`;

function buildProbe(): { bin: string; error: string } {
  const crate = join(PROBE, 'crate');
  mkdirSync(join(crate, 'src'), { recursive: true });
  writeFileSync(join(crate, 'Cargo.toml'), CARGO_TOML);
  copyFileSync(join(HERE, 'probe', 'main.rs'), join(crate, 'src', 'main.rs'));
  copyFileSync(join(REPO, 'Cargo.lock'), join(crate, 'Cargo.lock'));
  const args = ['build', '--offline', '--target-dir', join(PROBE, 'target')];
  const env = { ...process.env, CARGO_INCREMENTAL: '0', CARGO_PROFILE_DEV_DEBUG: '0', CARGO_TERM_COLOR: 'never' };
  const run = spawnSync('cargo', args, { cwd: crate, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, env });
  if (run.error) return { bin: '', error: `cargo could not run: ${run.error.message}` };
  if (run.status !== 0) {
    const said = `${run.stdout ?? ''}\n${run.stderr ?? ''}`.split('\n').filter((l) => !/Blocking waiting|Compiling|Finished|Downloaded|Downloading/.test(l)).join('\n');
    return { bin: '', error: `cargo ${args.join(' ')} failed in the probe's crate: ${tilde(said.split(REPO).join('<repo>')).slice(-4000)}` };
  }
  return { bin: join(PROBE, 'target', 'debug', 'acceptance-2888-redraft-probe'), error: '' };
}

export function useProbe(): () => string {
  let dir = '';
  let error = '';
  beforeAll(() => {
    if (notReference()) return;
    dir = mkdtempSync(join(tmpdir(), 'deep-2888-redraft-probe-'));
    const built = buildProbe();
    error = built.error;
    if (error === '') copyFileSync(built.bin, join(dir, 'probe'));
  }, 3_600_000);
  afterAll(() => { if (dir) rmSync(dir, { recursive: true, force: true }); dir = ''; });
  return () => {
    expect(error, 'the probe builds against this checkout\'s deep-scene3d-render').toBe('');
    return join(dir, 'probe');
  };
}

export interface Held {
  name: string;
  drawn: boolean;
  first: number;
  firstLeft: number;
  held: number;
  cascaded: boolean;
  mirrorCascaded: boolean;
  localMaps: number;
  estimateFixed: number;
  raised: string[];
}

export function heldOnDevice(bin: string, docs: { name: string; doc: JsonObject; size: [number, number] }[]): Held[] {
  const run = spawnSync(bin, [], { cwd: REPO, input: JSON.stringify({ look: LOOK, docs }), encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, timeout: 1_200_000, killSignal: 'SIGKILL' });
  if (run.error) throw Error(`the probe could not run: ${run.error.message}`);
  const lines = (run.stdout ?? '').split('\n').filter((l) => l !== '');
  let answer: JsonValue = null;
  try { answer = JSON.parse(lines.at(-1) ?? 'null') as JsonValue; } catch { answer = null; }
  if (isObject(answer) && answer['code'] === 'no_device') blocked(`the probe found no GPU to draw on: ${shown(answer['reason'])}`);
  expect(run.status, `the probe exited 0 (${run.signal ?? 'no signal'}); stdout: ${(run.stdout ?? '').slice(0, 1500)}; stderr: ${tilde(run.stderr ?? '').slice(-3000)}`).toBe(0);
  const a = obj(answer, 'the probe\'s answer');
  expect(a['ok'], `the probe accepted the request: ${shown(a)}`).toBe(true);
  return arr(a['readings'], 'the probe\'s readings').map((value, i) => {
    const r = obj(value, `reading ${i}`);
    expect(r['refused'], `${String(r['name'])}: the document makes a scene`).toBeUndefined();
    if (r['held'] === null || r['first'] === null) blocked(`${String(r['name'])}: the device reports no allocated size (Metal's currentAllocatedSize), so its bytes can't be read`);
    return {
      name: String(r['name']), drawn: r['drawn'] === true, first: Number(r['first']), firstLeft: Number(r['first_left']), held: Number(r['held']),
      cascaded: r['cascaded'] === true, mirrorCascaded: r['mirror_cascaded'] === true, localMaps: Number(r['local_maps']),
      estimateFixed: Number(r['estimate_fixed']), raised: arr(r['raised'], 'raised').map(String),
    };
  });
}

export function cleanDraw(h: Held): void {
  expect(h.drawn, `${h.name}: the renderer drew both its frames`).toBe(true);
  expect(h.raised, `${h.name}: the device raised no error`).toEqual([]);
}

export const firstUse = (h: Held): string => `${h.name}: ${mb(h.first)} the first time in the process (${mb(h.firstLeft)} kept by the device after that renderer was dropped), ${mb(h.held)} again`;

export function localPairs(bin: string): { kind: LocalKind; cast: Held; bare: Held }[] {
  const kinds: LocalKind[] = ['point', 'spot'];
  const readings = heldOnDevice(bin, kinds.flatMap((kind) => [
    { name: `one shadowed ${kind}`, doc: localDoc(kind, true), size: LOCAL_PIXELS },
    { name: `one ${kind} with its shadow off`, doc: localDoc(kind, false), size: LOCAL_PIXELS },
  ]));
  return kinds.map((kind, k) => {
    const [cast, bare] = [readings[2 * k]!, readings[2 * k + 1]!];
    cleanDraw(cast);
    cleanDraw(bare);
    expect(cast.localMaps, `${cast.name}: the renderer draws one local map`).toBe(1);
    expect(bare.localMaps, `${bare.name}: the renderer draws no local map`).toBe(0);
    console.log(`#2888 ${firstUse(cast)}; ${firstUse(bare)}`);
    const floor = LOCAL_SIDE ** 2 * layersOf(kind) * LEAST_DEPTH_BYTES;
    expect(cast.held - bare.held, `${mapName(kind)}: the device holds at least the ${mb(floor)} of ${layersOf(kind)} ${LOCAL_SIDE} px layer${layersOf(kind) === 1 ? '' : 's'} of the smallest depth format for it`).toBeGreaterThanOrEqual(floor);
    return { kind, cast, bare };
  });
}
