import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { encodePng, sha256, type JsonObject } from '../428/helpers.ts';
import { decodePng, imageBytes, list, readGltf, type Image } from '../428/reference.ts';
import type { Fetched } from '../435/materials-redraft-ac16/helpers.ts';

function halved(im: Image): Image {
  const [width, height] = [im.width / 2, im.height / 2];
  const rgba = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) for (let c = 0; c < 4; c++) {
    const at = (dx: number, dy: number): number => im.rgba[((2 * y + dy) * im.width + 2 * x + dx) * 4 + c]!;
    rgba[(y * width + x) * 4 + c] = Math.round((at(0, 0) + at(1, 0) + at(0, 1) + at(1, 1)) / 4);
  }
  return { ...im, width, height, rgba };
}

const padded = (bytes: Buffer, fill: number): Buffer => Buffer.concat([bytes, Buffer.alloc(-bytes.length & 3, fill)]);

function glb(json: JsonObject, bin: Buffer): Buffer {
  const chunk = (type: string, body: Buffer): Buffer => {
    const head = Buffer.alloc(8);
    head.writeUInt32LE(body.length, 0); head.write(type, 4, 'latin1');
    return Buffer.concat([head, body]);
  };
  const chunks = Buffer.concat([chunk('JSON', padded(Buffer.from(JSON.stringify(json)), 0x20)), chunk('BIN\0', bin)]);
  const head = Buffer.alloc(12);
  head.write('glTF', 0, 'latin1'); head.writeUInt32LE(2, 4); head.writeUInt32LE(12 + chunks.length, 8);
  return Buffer.concat([head, chunks]);
}

export function withHalvedImages(f: Fetched, dir: string): Fetched {
  const json = structuredClone(f.gltf.json);
  let bin = padded(f.gltf.bin, 0);
  list(f.gltf, 'images').forEach((image, i) => {
    const png = encodePng(halved(decodePng(imageBytes(f.gltf, i))));
    (json['bufferViews'] as JsonObject[])[image['bufferView'] as number] = { buffer: 0, byteOffset: bin.length, byteLength: png.length };
    bin = Buffer.concat([bin, padded(png, 0)]);
  });
  (json['buffers'] as JsonObject[])[0]!['byteLength'] = bin.length;
  const bytes = glb(json, bin);
  const hash = sha256(bytes);
  const path = join(dir, hash);
  writeFileSync(path, bytes);
  return { setup: { ...f.setup, sha256: hash }, path, gltf: readGltf(bytes) };
}
