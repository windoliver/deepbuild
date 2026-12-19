import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { crc32, deflateSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';

type Rgb = [number, number, number];
type Step = { name: string; sha256?: string; job?: { kind: string; inputs: Step[] } };

const JOBS = join(import.meta.dirname, '..');
const TWO_FACES = readFileSync(join(JOBS, 'game', 'fixtures', 'two-faces.glb'));
const CENTROIDS = [[1 / 3, 1 / 3], [1 / 6, 2 / 3], [5 / 6, 1 / 3], [2 / 3, 2 / 3]];
const DOT = 0.06;
const INSIDE: Rgb = [230, 40, 40];
const OUTSIDE: Rgb = [40, 40, 230];

function run(tool: string[], params: unknown, inputs: Record<string, Buffer>): { outputs?: Record<string, Buffer> | undefined; refused?: string | undefined } {
  const encoded = Object.fromEntries(Object.entries(inputs).map(([name, b]) => [name, b.toString('base64')]));
  const ran = spawnSync(process.execPath, [join(JOBS, ...tool)], { input: JSON.stringify({ params, inputs: encoded }), encoding: 'utf8', maxBuffer: 1 << 28 });
  expect(ran.status, ran.stderr).toBe(0);
  const answer = JSON.parse(ran.stdout) as { outputs?: Record<string, string>; refused?: string };
  return { refused: answer.refused, outputs: answer.outputs && Object.fromEntries(Object.entries(answer.outputs).map(([name, b]) => [name, Buffer.from(b, 'base64')])) };
}

function png(size: number, paint: (u: number, v: number) => Rgb): Buffer {
  const rows = Buffer.alloc(size * (size * 3 + 1));
  for (let y = 0; y < size; y += 1) for (let x = 0; x < size; x += 1) rows.set(paint((x + 0.5) / size, (y + 0.5) / size), y * (size * 3 + 1) + 1 + x * 3);
  const chunk = (type: string, body: Buffer): Buffer => {
    const head = Buffer.alloc(8);
    head.writeUInt32BE(body.length, 0);
    head.write(type, 4, 'latin1');
    const tail = Buffer.alloc(4);
    tail.writeUInt32BE(crc32(Buffer.concat([head.subarray(4), body])) >>> 0, 0);
    return Buffer.concat([head, body, tail]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr.set([8, 2, 0, 0, 0], 8);
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(rows)), chunk('IEND', Buffer.alloc(0))]);
}

function textured(image: Buffer): Buffer {
  const length = TWO_FACES.readUInt32LE(12);
  const json = JSON.parse(TWO_FACES.subarray(20, 20 + length).toString('utf8'));
  const bin = TWO_FACES.subarray(28 + length, 28 + length + TWO_FACES.readUInt32LE(20 + length));
  json.bufferViews.push({ buffer: 0, byteOffset: bin.length, byteLength: image.length });
  json.images = [{ bufferView: json.bufferViews.length - 1, mimeType: 'image/png' }];
  json.textures = [{ source: 0 }];
  json.materials = [{ name: 'painted', pbrMetallicRoughness: { baseColorTexture: { index: 0, texCoord: 1 } } }];
  for (const p of json.meshes[0].primitives) p.material = 0;
  const body = Buffer.concat([bin, image, Buffer.alloc((4 - (image.length % 4)) % 4)]);
  json.buffers = [{ byteLength: body.length }];
  const raw = Buffer.from(JSON.stringify(json));
  const text = Buffer.concat([raw, Buffer.alloc((4 - (raw.length % 4)) % 4, 0x20)]);
  const head = Buffer.alloc(28);
  head.write('glTF', 0, 'latin1');
  head.writeUInt32LE(2, 4);
  head.writeUInt32LE(28 + text.length + 8 + body.length, 8);
  head.writeUInt32LE(text.length, 12);
  head.write('JSON', 16, 'latin1');
  const binHead = Buffer.alloc(8);
  binHead.writeUInt32LE(body.length, 0);
  binHead.write('BIN\0', 4, 'latin1');
  return Buffer.concat([head.subarray(0, 20), text, binHead, body]);
}

const dotted = textured(png(64, (u, v) => (CENTROIDS.some(([a, b]) => Math.hypot(u - a!, v - b!) < DOT) ? INSIDE : OUTSIDE)));
const plain = textured(png(64, () => INSIDE));
const bakedFrom = (source: Buffer): Buffer => run(['game', 'tool', 'atlas.mjs'], { size: 64 }, { mesh: TWO_FACES, source }).outputs!['mesh']!;
const texelsFound = async (baked: Buffer, source: Buffer): Promise<string[]> => {
  const { checkAtlas } = await import(join(JOBS, 'game', 'check', 'atlas.mjs')) as { checkAtlas: (a: Buffer, b: Buffer, c: Buffer) => string[] };
  return checkAtlas(TWO_FACES, baked, source);
};

describe('the atlas bake from a source mesh and atlas.texels', () => {
  it('passes a bake from the source and fails one that paints each face with its centroid colour, naming a texel inside the face', async () => {
    expect(await texelsFound(bakedFrom(dotted), dotted)).toEqual([]);
    const found = await texelsFound(bakedFrom(plain), dotted);
    expect(found).toHaveLength(1);
    expect(found[0]).toMatch(/^4 of 4 faces have a uv1 texel, at the centroid or inside the face, that reads another colour/);
    expect(found[0]).toContain(`for [${OUTSIDE.join(',')},255]`);
  });
});

describe('asset.game plans the atlas bake of a textured mesh', () => {
  it('gives the atlas the textured mesh as source when the mesh is under budget and asks for an atlas bake', () => {
    const planned = run(['game', 'tool', 'asset.mjs'], { class: 'prop', prompt: 'panel', height: 1, budget: 'small_prop', bake: 'atlas' }, { mesh: dotted, '#plan': Buffer.from(JSON.stringify({ given: { mesh: { sha256: 'a'.repeat(64) } } })) });
    expect(planned.refused).toBeUndefined();
    const plan = JSON.parse(planned.outputs!['plan']!.toString('utf8')) as Step[];
    const atlas = plan.find((step) => step.name === 'lod0')!.job!;
    expect(atlas.kind).toBe('atlas');
    expect(atlas.inputs.map((input) => input.name)).toEqual(['mesh', 'source']);
    expect(atlas.inputs[1]!.sha256).toBe('a'.repeat(64));
  });
});
