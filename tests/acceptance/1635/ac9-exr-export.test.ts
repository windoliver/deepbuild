import { spawnSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { dot } from '../418/helpers.ts';
import { DOC, present, scenario } from '../501/helpers.ts';
import { AC, buildShow, halves, onReferenceMac, readExr, useTemp, type ExrPart, type JsonObject } from './helpers.ts';

const SIZE: [number, number] = [256, 256];
const PATCH = 16;
const HALF_ROUNDING = 2 ** -11;

function patchScene(): JsonObject {
  const doc = dot('exr-still-1635') as JsonObject;
  const items = doc['items'] as Record<string, JsonObject>;
  (items['m-glow']!['params'] as JsonObject)['emission_strength'] = PATCH;
  (items['dot']!['params'] as JsonObject)['size'] = [2.4, 2.4, 2.4];
  items['back'] = { id: 'back', kind: 'mark.box@1', name: 'Back', order: 'a3', layer: 'main', params: { size: [8, 8, 0.2], paint: { fill: { role: 'dot' } } }, at: { pos: [0, 0, -2] } };
  return { ...doc, size: SIZE };
}

interface Exported { exr: ExrPart; readback: Record<string, Buffer> }

function exportStill(dir: string, planted?: string): Exported {
  const evidence = join(dir, 'evidence');
  const out = join(dir, 'still.exr');
  const calls: JsonObject[] = [
    present(DOC.a, patchScene()),
    { call: 'export', doc: DOC.a, out, range: { still: { t: '0s' } }, size: SIZE, video: { codec: 'exr' }, readback: true },
  ];
  const r = spawnSync(buildShow(), ['run', ...(planted ? ['--planted', planted] : [])], {
    cwd: dir, input: `${JSON.stringify(scenario(evidence, calls))}\n`, encoding: 'utf8', maxBuffer: 512 * 1024 * 1024, timeout: 1_800_000, killSignal: 'SIGKILL',
  });
  expect(r.status, `deep-show run${planted ? ` --planted ${planted}` : ''} exits 0: ${(r.stderr ?? '').slice(-1500)}`).toBe(0);
  const answer = JSON.parse(r.stdout.split('\n')[0]!) as JsonObject;
  expect(answer['ok'], `deep-show run accepted the scenario: ${JSON.stringify(answer).slice(0, 1500)}`).toBe(true);
  const reply = (answer['replies'] as JsonObject[])[1]!;
  if (reply['code'] === 'unsupported_platform') throw new Error('INCONCLUSIVE: the export reports unsupported_platform');
  expect(reply['outcome'], `the exr still is exported: ${JSON.stringify(reply).slice(0, 1500)}`).toBe('exported');
  const files = readdirSync(dir).filter((f) => f.endsWith('.exr'));
  expect(files, 'the exr export writes one file for a still').toEqual(['still.exr']);
  const layers = ((reply['readback'] as JsonObject | undefined)?.['layers'] ?? {}) as Record<string, string>;
  const readback: Record<string, Buffer> = {};
  for (const name of ['color', 'depth', 'normal', 'id']) {
    const sha = layers[name];
    expect(sha, `the export's readback names the GPU readback of ${name} by its SHA-256`).toMatch(/^[0-9a-f]{64}$/);
    readback[name] = readFileSync(join(evidence, sha!.slice(0, 2), sha!.slice(2)));
  }
  const parts = readExr(out, dir);
  expect(parts.length, 'still.exr holds one part').toBe(1);
  return { exr: parts[0]!, readback };
}

function layer(part: ExrPart, name: string): Map<string, { dtype: string; data: Buffer }> {
  const out = new Map<string, { dtype: string; data: Buffer }>();
  for (const [channel, c] of part.channels) {
    const dot = channel.lastIndexOf('.');
    if (dot > 0 && channel.slice(0, dot) === name) out.set(channel.slice(dot + 1), c);
  }
  return out;
}

function nearHalf(exr: Float32Array, gpu: (i: number) => number, layerName: string, channel: string): void {
  for (let i = 0; i < exr.length; i++) {
    const want = gpu(i);
    if (Math.abs(exr[i]! - want) > Math.abs(want) * HALF_ROUNDING + 2 ** -24) {
      expect.fail(`layer ${layerName}: channel ${channel} pixel (${i % SIZE[0]}, ${Math.floor(i / SIZE[0])}) reads ${exr[i]}, the GPU readback ${want} (beyond half-float rounding)`);
    }
  }
}

function holdsEveryLayer({ exr, readback }: Exported): void {
  expect(exr.compression, 'still.exr is compressed ZIP or PIZ').toMatch(/ZIP_COMPRESSION|PIZ_COMPRESSION/);
  const color = layer(exr, 'color');
  expect([...color.keys()].sort(), 'layer color: channels R, G, B, A').toEqual(['A', 'B', 'G', 'R']);
  ['R', 'G', 'B', 'A'].forEach((c, k) => {
    expect(color.get(c)!.dtype, `layer color: channel ${c} is half float`).toBe('float16');
    nearHalf(halves(color.get(c)!.data), (i) => readback['color']!.readFloatLE((i * 4 + k) * 4), 'color', c);
  });
  const r = halves(color.get('R')!.data);
  for (let y = SIZE[1] / 2 - 2; y <= SIZE[1] / 2 + 2; y++) for (let x = SIZE[0] / 2 - 2; x <= SIZE[0] / 2 + 2; x++) {
    const v = r[y * SIZE[0] + x]!;
    expect(Math.abs(v - PATCH) / PATCH, `layer color: the emissive patch at (${x}, ${y}) reads ${v}, want ${PATCH}`).toBeLessThanOrEqual(HALF_ROUNDING);
  }
  const depth = [...layer(exr, 'depth').values()];
  expect(depth.length, 'layer depth: one channel').toBe(1);
  expect(depth[0]!.dtype, 'layer depth: 32-bit float').toBe('float32');
  expect(depth[0]!.data.equals(readback['depth']!), 'layer depth: equal bit for bit to the GPU readback').toBe(true);
  const normal = layer(exr, 'normal');
  expect([...normal.keys()].sort(), 'layer normal: channels X, Y, Z').toEqual(['X', 'Y', 'Z']);
  ['X', 'Y', 'Z'].forEach((c, k) => nearHalf(halves(normal.get(c)!.data), (i) => readback['normal']!.readFloatLE((i * 3 + k) * 4), 'normal', c));
  const id = [...layer(exr, 'id').values()];
  expect(id.length, 'layer id: one channel').toBe(1);
  expect(id[0]!.dtype, 'layer id: 32-bit unsigned').toBe('uint32');
  expect(id[0]!.data.equals(readback['id']!), 'layer id: equal to the GPU readback').toBe(true);
}

describe(`${AC[9]} the exr export: scene-linear color within half rounding, depth 32-bit bit for bit, normal and ID as read back; the tone-mapped and half-depth writers fail`, () => {
  const temp = useTemp();

  it(`${AC[9]} a 3D still with an emissive patch of radiance 16 reads back through the independent reader: color, the patch at 16, depth, normal and ID`, () => {
    onReferenceMac();
    holdsEveryLayer(exportStill(temp()));
  }, 7_200_000);

  it(`${AC[9]} planted exr_writes_tone_mapped fails, naming the layer color`, () => {
    onReferenceMac();
    expect(() => holdsEveryLayer(exportStill(temp(), 'exr_writes_tone_mapped'))).toThrow(/layer color/);
  }, 7_200_000);

  it(`${AC[9]} planted exr_depth_half fails, naming the layer depth`, () => {
    onReferenceMac();
    expect(() => holdsEveryLayer(exportStill(temp(), 'exr_depth_half'))).toThrow(/layer depth/);
  }, 7_200_000);
});
