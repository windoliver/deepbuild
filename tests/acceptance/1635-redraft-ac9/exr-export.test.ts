import { spawnSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { DOC, present, presented, scenario } from '../501/helpers.ts';
import { AC, buildShow, halves, onReferenceMac, readExr, useTemp, type ExrChannel, type ExrPart, type JsonObject } from '../1635/helpers.ts';

const SIZE: [number, number] = [256, 256];
const RADIANCE = 16;
const HALF_ROUNDING = 2 ** -11;
const PX_PER_M = 32;
const PATCH_M = 2;
const BACKDROP_M = 6;

function patchScene(): JsonObject {
  const items: JsonObject[] = [
    { id: 'cam', kind: 'camera@1', name: 'Camera', order: 'a0', params: { projection: 'orthographic', position: [0, 0, 10], target: [0, 0, 0], view_width: SIZE[0] / PX_PER_M } },
    { id: 'backdrop', kind: 'mark.box@1', name: 'Backdrop', order: 'a1', params: { size: [BACKDROP_M, BACKDROP_M, 0.2], paint: { fill: { role: 'muted' } } }, at: { pos: [0, 0, -2] } },
    { id: 'patch', kind: 'mark.box@1', name: 'Patch', order: 'a2', params: { size: [PATCH_M, PATCH_M, 0.2], paint: { fill: { role: 'ink' } } }, at: { pos: [0, 0, 0] }, material: 'm-glow' },
    { id: 'm-glow', kind: 'material@1', name: 'Glow', order: 'a3', params: { base_color: [0, 0, 0, 1], emission: [1, 1, 1], emission_strength: RADIANCE } },
    { id: 'sky', kind: 'sky@1', name: 'Sky', order: 'z1', params: { ambient_top: [0, 0, 0], ambient_low: [0, 0, 0] } },
  ];
  return {
    format: 1, id: 'exr-patch-1635', profile: 'scene', title: 'EXR patch', description: 'An emissive patch of radiance 16 before a dark backdrop, seen square on.',
    size: SIZE, camera: 'cam', transport: { span: '2s' }, requires: { modules: { scene3d: '^1' } },
    items: Object.fromEntries(items.map((i) => [i['id'] as string, i])),
  };
}

interface Exported { exr: ExrPart; readback: Record<string, Buffer> }

function exportStill(dir: string, planted?: string): Exported {
  const evidence = join(dir, 'evidence');
  const out = join(dir, 'still.exr');
  const calls: JsonObject[] = [
    present(DOC.a, patchScene()),
    { call: 'export', doc: DOC.a, out, range: { still: { t: '0s' } }, size: SIZE, video: { codec: 'exr' }, readback: true },
  ];
  const run = spawnSync(buildShow(), ['run', ...(planted ? ['--planted', planted] : [])], {
    cwd: dir, input: `${JSON.stringify(scenario(evidence, calls))}\n`, encoding: 'utf8', maxBuffer: 512 * 1024 * 1024, timeout: 1_800_000, killSignal: 'SIGKILL',
  });
  expect(run.status, `deep-show run${planted ? ` --planted ${planted}` : ''} exits 0: ${(run.stderr ?? '').slice(-1500)}`).toBe(0);
  const answer = JSON.parse(run.stdout.split('\n')[0]!) as JsonObject;
  expect(answer['ok'], `deep-show run took the scenario: ${JSON.stringify(answer).slice(0, 1500)}`).toBe(true);
  const [shown, exported] = answer['replies'] as JsonObject[];
  presented(shown!, 'the patch scene');
  if (exported!['code'] === 'unsupported_platform') throw new Error('INCONCLUSIVE: the exr export reports unsupported_platform');
  expect(exported!['outcome'], `the exr still is exported: ${JSON.stringify(exported).slice(0, 1500)}`).toBe('exported');
  expect(readdirSync(dir).filter((f) => f.endsWith('.exr')), 'the exr still writes exactly its out file').toEqual(['still.exr']);
  const layers = ((exported!['readback'] as JsonObject | undefined)?.['layers'] ?? {}) as Record<string, string>;
  const readback: Record<string, Buffer> = {};
  for (const name of ['color', 'depth', 'normal', 'id']) {
    expect(layers[name], `readback.layers.${name} names the GPU readback by its SHA-256`).toMatch(/^[0-9a-f]{64}$/);
    readback[name] = readFileSync(join(evidence, layers[name]!.slice(0, 2), layers[name]!.slice(2)));
  }
  const parts = readExr(out, dir);
  expect(parts.length, 'still.exr holds one part').toBe(1);
  return { exr: parts[0]!, readback };
}

function channelsOf(part: ExrPart, layer: string): Map<string, ExrChannel> {
  const found = new Map<string, ExrChannel>();
  for (const [name, c] of part.channels) {
    const dot = name.lastIndexOf('.');
    if (dot > 0 && name.slice(0, dot).toLowerCase() === layer) found.set(name.slice(dot + 1), c);
  }
  expect(found.size, `layer ${layer}: present in still.exr (channels ${[...part.channels.keys()].join(', ')})`).toBeGreaterThan(0);
  for (const [name, c] of found) expect(c.shape, `layer ${layer}: channel ${name} is the frame's size`).toEqual([SIZE[1], SIZE[0]]);
  return found;
}

function withinHalfRounding(exr: Float32Array, gpu: (i: number) => number, layer: string, channel: string): void {
  for (let i = 0; i < exr.length; i++) {
    const want = gpu(i);
    if (!(Math.abs(exr[i]! - want) <= Math.abs(want) * HALF_ROUNDING + 2 ** -24)) {
      expect.fail(`layer ${layer}: channel ${channel} at pixel (${i % SIZE[0]}, ${Math.floor(i / SIZE[0])}) reads ${exr[i]}, the GPU readback ${want}, beyond half-float rounding`);
    }
  }
}

const centre = (dx = 0, dy = 0): number => (SIZE[1] / 2 + dy) * SIZE[0] + SIZE[0] / 2 + dx;
const ON_BACKDROP = centre(Math.round(((PATCH_M + BACKDROP_M) / 4) * PX_PER_M), 0);

function holdsEveryLayer({ exr, readback }: Exported): void {
  const color = channelsOf(exr, 'color');
  ['R', 'G', 'B'].forEach((c, k) => {
    const ch = color.get(c);
    expect(ch, `layer color: has channel ${c}`).toBeDefined();
    expect(ch!.dtype, `layer color: channel ${c} is half float`).toBe('float16');
    withinHalfRounding(halves(ch!.data), (i) => readback['color']!.readFloatLE((i * 4 + k) * 4), 'color', c);
    const v = halves(ch!.data);
    const half = (PATCH_M * PX_PER_M) / 4;
    for (let dy = -half; dy < half; dy++) for (let dx = -half; dx < half; dx++) {
      const at = v[centre(dx, dy)]!;
      if (!(Math.abs(at - RADIANCE) <= RADIANCE * HALF_ROUNDING)) expect.fail(`layer color: channel ${c} of the patch at (${SIZE[0] / 2 + dx}, ${SIZE[1] / 2 + dy}) reads ${at}, not ${RADIANCE}`);
    }
  });

  const depth = [...channelsOf(exr, 'depth').values()];
  expect(depth.length, 'layer depth: one channel').toBe(1);
  expect(depth[0]!.dtype, 'layer depth: 32-bit float').toBe('float32');
  expect(depth[0]!.data.equals(readback['depth']!), 'layer depth: equal bit for bit to the GPU readback').toBe(true);
  expect(depth[0]!.data.readFloatLE(centre() * 4), 'layer depth: the patch and the backdrop lie at different depths').not.toBe(depth[0]!.data.readFloatLE(ON_BACKDROP * 4));

  const normal = channelsOf(exr, 'normal');
  const axes = normal.has('X') ? ['X', 'Y', 'Z'] : ['R', 'G', 'B'];
  axes.forEach((c, k) => {
    const ch = normal.get(c);
    expect(ch, `layer normal: has channel ${c} (channels ${[...normal.keys()].join(', ')})`).toBeDefined();
    expect(ch!.dtype, `layer normal: channel ${c} is half float`).toBe('float16');
    withinHalfRounding(halves(ch!.data), (i) => readback['normal']!.readFloatLE((i * 3 + k) * 4), 'normal', c);
  });

  const id = [...channelsOf(exr, 'id').values()];
  expect(id.length, 'layer id: one channel').toBe(1);
  expect(['uint32', 'float32'], `layer id: 32-bit, not ${id[0]!.dtype}`).toContain(id[0]!.dtype);
  const idAt = (i: number): number => (id[0]!.dtype === 'uint32' ? id[0]!.data.readUInt32LE(i * 4) : id[0]!.data.readFloatLE(i * 4));
  expect(readback['id']!.length, 'layer id: the GPU readback holds one u32 a pixel').toBe(SIZE[0] * SIZE[1] * 4);
  for (let i = 0; i < SIZE[0] * SIZE[1]; i++) {
    if (idAt(i) !== readback['id']!.readUInt32LE(i * 4)) expect.fail(`layer id: pixel (${i % SIZE[0]}, ${Math.floor(i / SIZE[0])}) reads ${idAt(i)}, the GPU readback ${readback['id']!.readUInt32LE(i * 4)}`);
  }
  expect(idAt(centre()), 'layer id: the patch and the backdrop are told apart').not.toBe(idAt(ON_BACKDROP));

  expect(exr.compression, 'still.exr is compressed ZIP or PIZ').toMatch(/ZIP_COMPRESSION|PIZ_COMPRESSION/);
}

describe(`${AC[9]} an exr still of a scene the document's own roles paint: scene-linear color, 32-bit depth, normal and ID, read back by the independent reader`, () => {
  const temp = useTemp();

  it(`${AC[9]} an emissive patch of radiance 16 before a backdrop reads back color within half rounding and 16 at the patch, depth bit for bit, normal and ID as the GPU read them`, () => {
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
