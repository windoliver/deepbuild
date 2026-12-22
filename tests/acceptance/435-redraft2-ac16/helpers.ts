import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterAll, beforeAll, expect } from 'vitest';
import { REPO, frameAt, framesOf, insideAt, readIds, readLinear, shown, type JsonObject } from '../428/helpers.ts';
import { list, type Gltf } from '../428/reference.ts';
import { ASSET, PIXELS, droppedFailures, runGpu, view3dOf, type Fetched } from '../435/materials-redraft-ac16/helpers.ts';
import { FLOOR, decodeImages, lobeTextureInputs } from '../435/materials-redraft-ac16/reference.ts';
import { tracedInWorld } from './geometry.ts';
import { withHalvedImages } from './halved.ts';
import { holdPixels } from './reference.ts';
import { OVER_THE_IMAGE_CAP } from './samples.ts';

const TOLERANCE = 0.01;
const SEED = 435;
const BUILD = ['cargo', 'build', '--locked', '--bin', 'deep-gpu'];

export function useGpu(): () => string {
  let dir = '';
  beforeAll(() => {
    const env = { ...process.env, CARGO_INCREMENTAL: '0', CARGO_PROFILE_DEV_DEBUG: '0' };
    const built = spawnSync(join(REPO, 'scripts', 'lease'), BUILD, { cwd: REPO, env, encoding: 'utf8', maxBuffer: 2 ** 28 });
    expect(built.status, `scripts/lease ${BUILD.join(' ')}: ${(built.stderr ?? '').slice(-3000)}`).toBe(0);
    dir = mkdtempSync(join(tmpdir(), 'deep-435-bin-'));
    copyFileSync(join(resolve(REPO, process.env['CARGO_TARGET_DIR'] ?? 'target'), 'debug', 'deep-gpu'), join(dir, 'deep-gpu'));
  }, 7_200_000);
  afterAll(() => { rmSync(dir, { recursive: true, force: true }); });
  return () => join(dir, 'deep-gpu');
}

export interface Verdict { unjudged: string[]; wrong: string[] }

const materialName = (g: Gltf, i: number): string => `material ${i} (${String(list(g, 'materials')[i]!['name'])})`;

export const lobeTextured = (samples: Fetched[]): { material: string; textures: string[] }[] => samples.flatMap((s) => (
  list(s.gltf, 'materials').map((_, i) => ({ material: `${s.setup.name} ${materialName(s.gltf, i)}`, textures: lobeTextureInputs(s.gltf, i) }))
)).filter((m) => m.textures.length > 0);

function shuffled(pixels: [number, number][]): [number, number][] {
  const out = [...pixels];
  let state = SEED;
  for (let i = out.length - 1; i > 0; i--) {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    const j = state % (i + 1);
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}

function judgeRender(f: Fetched, reply: JsonObject, out: string, { unjudged, wrong }: Verdict): void {
  const { gltf, setup: { name, view, light, judged, backdrop } } = f;
  const frame = frameAt(framesOf(reply, name), 0, name);
  const linear = readLinear(out, frame.linear, view.size, `${name}: linear`);
  const ids = readIds(out, frame, `${name}: ids`);
  const inside: [number, number][] = [];
  for (let y = 0; y < ids.height; y++) for (let x = 0; x < ids.width; x++) {
    const id = ids.at(x, y);
    if (id && (id === ASSET || id.startsWith(`${ASSET}#`)) && insideAt(ids, id, x, y, 2)) inside.push([x, y]);
  }
  const held = holdPixels(gltf, tracedInWorld(gltf, backdrop?.tris ?? []), { view, light, judged, images: decodeImages(gltf, judged) }, shuffled(inside), PIXELS);
  const spread = judged.map((m) => `${held.pixels.filter((p) => p.material === m).length} pixels on ${materialName(gltf, m)}`).join(', ');
  if (held.pixels.length < PIXELS) unjudged.push(`${name}: ${PIXELS} pixels are to be held to the CPU reference, not ${spread}; the others: ${[...held.refused].map(([why, n]) => `${n} ${why}`).join(', ')}`);
  let worst = 0;
  for (const p of held.pixels) {
    const drawn = linear.at(p.x, p.y);
    const off = Math.max(...drawn.map((v, c) => Math.abs(v - p.value[c]!) / Math.max(p.value[c]!, FLOOR)));
    worst = Math.max(worst, off);
    if (!(off <= TOLERANCE)) wrong.push(`${name} ${materialName(gltf, p.material)} at (${p.x}, ${p.y}), sampling ${p.textures.join(', ')}: drawn ${drawn.map((v) => v.toFixed(5)).join(', ')}, the CPU reference ${p.value.map((v) => v.toFixed(5)).join(', ')}, off by ${(100 * off).toFixed(2)}%`);
  }
  console.log(`${name}: ${spread}; the worst is off by ${(100 * worst).toFixed(2)}%`);
}

export function checkSamples(bin: string, out: string, samples: Fetched[], planted?: string): Verdict {
  const verdict: Verdict = { unjudged: [], wrong: [] };
  const attempt = (judge: () => void): void => {
    try { judge(); } catch (e) { verdict.unjudged.push((e as Error).message); }
  };
  attempt(() => {
    const [probed] = runGpu(bin, out, [{ call: 'probe', files: Object.fromEntries(samples.map((s) => [s.setup.sha256, s.path])) }], planted);
    expect(probed!['code'], `the probe was answered, not refused: ${shown(probed)}`).toBeUndefined();
    verdict.wrong.push(...droppedFailures(samples, probed!));
  });
  for (const s of samples) attempt(() => {
    const drawn = s.setup.name === OVER_THE_IMAGE_CAP ? withHalvedImages(s, out) : s;
    judgeRender(drawn, runGpu(bin, out, [view3dOf(drawn, out)], planted)[0]!, out, verdict);
  });
  return verdict;
}
