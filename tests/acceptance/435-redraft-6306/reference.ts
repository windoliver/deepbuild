import { crc32, deflateSync } from 'node:zlib';
import { greenUp, stretchedCos } from '../428-redraft-6306/reference.ts';
import {
  add, brdfCos, decodePng, dot, frameOf, imageBytes, list, orthoPoint, scale, schlick, trace, traceable, unit,
  type Frame, type Gltf, type Image, type JsonObject, type Rgb, type V3,
} from '../428/reference.ts';
import { decodeImages, lobeReference, sampleRgba, texturesOf, transformUv, type RefPixel, type Rgba } from '../435/materials-redraft-ac16/reference.ts';
import type { SampleSetup } from '../435/materials-redraft-ac16/samples.ts';

const BASE = 'baseColorTexture';
const METALLIC_ROUGHNESS = 'metallicRoughnessTexture';
const NORMAL = 'normalTexture';
const GRAIN = 'KHR_materials_anisotropy/anisotropyTexture';
const COAT_NORMAL = 'KHR_materials_clearcoat/clearcoatNormalTexture';
const TO_VIEW: V3 = [0, 0, 1];

function imagesOf(g: Gltf, materials: number[]): Map<number, Image> {
  const images = decodeImages(g, materials);
  const directions = new Set(materials.flatMap((m) => texturesOf(g, m).filter((u) => [NORMAL, GRAIN, COAT_NORMAL].includes(u.input)).map((u) => u.image)));
  for (const i of directions) images.set(i, greenUp(images.get(i)!));
  return images;
}

const turned = (fr: Frame, c: Rgba): V3 => unit(add(add(scale(fr.t, 2 * c[0] - 1), scale(fr.b, 2 * c[1] - 1)), scale(fr.n, 2 * c[2] - 1)));

export function sampledPixels(g: Gltf, s: SampleSetup, order: [number, number][], count: number): RefPixel[] {
  const tr = traceable(g, s.backdrop?.tris ?? []);
  const images = imagesOf(g, s.judged);
  const held = lobeReference(g, tr, {
    view: s.view, light: s.light, backdrop: s.backdrop?.tris ?? [], backdropColor: s.backdrop?.color ?? (() => [0, 0, 0]), images, judged: new Set(s.judged),
  }, order, count).filter((p) => p.value !== null);
  return held.map((p) => {
    const gm = tr.materials.get(p.material)!;
    if (!gm.lobes.anisotropy) return p;
    const hit = trace(tr, orthoPoint(s.view, p.x + 0.5, p.y + 0.5, 1000), [0, 0, -1], (h) => h.front || gm.doubleSided)!;
    const read = new Map(texturesOf(g, p.material).map((u) => [u.input, sampleRgba(images.get(u.image)!, u.srgb, transformUv(u, hit.uv[u.texCoord]!))]));
    const [base, mr, normal, grain, coatNormal] = [BASE, METALLIC_ROUGHNESS, NORMAL, GRAIN, COAT_NORMAL].map((input) => read.get(input)!) as [Rgba, Rgba, Rgba, Rgba, Rgba];
    const fr = frameOf(hit, gm.doubleSided);
    const at = { ...fr, n: turned(fr, normal) };
    const lobes = {
      ...gm.lobes, base: gm.lobes.base.map((c, i) => c * base[i]!) as Rgb, roughness: gm.lobes.roughness * mr[1], metallic: gm.lobes.metallic * mr[2],
      anisotropy: { strength: gm.lobes.anisotropy.strength * grain[2], rotation: gm.lobes.anisotropy.rotation + Math.atan2(2 * grain[1] - 1, 2 * grain[0] - 1) },
    };
    const coat = ((list(g, 'materials')[p.material]!['extensions'] as JsonObject)['KHR_materials_clearcoat'] as JsonObject)['clearcoatFactor'] as number;
    const under = Math.PI * (1 - coat * schlick(0.04, 1, dot(turned(fr, coatNormal), TO_VIEW)));
    const asLanded = brdfCos(lobes, at, TO_VIEW, TO_VIEW); const asDesigned = stretchedCos(lobes, at, TO_VIEW, TO_VIEW);
    return { ...p, value: p.value!.map((c, i) => c + under * (asDesigned[i]! - asLanded[i]!)) as Rgb };
  });
}

function halved(im: Image): Image {
  const [width, height] = [im.width / 2, im.height / 2];
  const rgba = new Uint8Array(width * height * 4);
  const texel = (x: number, y: number, c: number): number => im.rgba[(y * im.width + x) * 4 + c]!;
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) for (let c = 0; c < 4; c++) {
    rgba[(y * width + x) * 4 + c] = Math.round((texel(2 * x, 2 * y, c) + texel(2 * x + 1, 2 * y, c) + texel(2 * x, 2 * y + 1, c) + texel(2 * x + 1, 2 * y + 1, c)) / 4);
  }
  return { ...im, width, height, rgba };
}

function encodePng(im: Image): Buffer {
  const row = im.width * 4;
  const raw = Buffer.alloc((row + 1) * im.height);
  for (let y = 0; y < im.height; y++) raw.set(im.rgba.subarray(y * row, (y + 1) * row), y * (row + 1) + 1);
  const chunk = (type: string, body: Buffer): Buffer => {
    const named = Buffer.concat([Buffer.from(type, 'latin1'), body]);
    const [size, sum] = [Buffer.alloc(4), Buffer.alloc(4)];
    size.writeUInt32BE(body.length); sum.writeUInt32BE(crc32(named));
    return Buffer.concat([size, named, sum]);
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(im.width, 0); header.writeUInt32BE(im.height, 4); header.set([8, 6, 0, 0, 0], 8);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', header), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

const padded = (bytes: Buffer, fill: number): Buffer => Buffer.concat([bytes, Buffer.alloc((4 - (bytes.length % 4)) % 4, fill)]);

export function glbWithHalvedMaps(g: Gltf): Buffer {
  const parts: Buffer[] = [];
  let end = 0;
  const bufferViews = list(g, 'bufferViews').map((view, i) => {
    const from = (view['byteOffset'] as number | undefined) ?? 0;
    const image = list(g, 'images').findIndex((im) => im['bufferView'] === i);
    const bytes = image < 0 ? g.bin.subarray(from, from + (view['byteLength'] as number)) : encodePng(halved(decodePng(imageBytes(g, image))));
    const at = { ...view, byteOffset: end, byteLength: bytes.length };
    parts.push(padded(bytes, 0)); end += parts.at(-1)!.length;
    return at;
  });
  const json = padded(Buffer.from(JSON.stringify({ ...g.json, buffers: [{ byteLength: end }], bufferViews })), 0x20);
  const head = Buffer.alloc(20); const binHead = Buffer.alloc(8);
  head.write('glTF', 'latin1'); head.writeUInt32LE(2, 4); head.writeUInt32LE(28 + json.length + end, 8); head.writeUInt32LE(json.length, 12); head.write('JSON', 16, 'latin1');
  binHead.writeUInt32LE(end, 0); binHead.write('BIN\0', 4, 'latin1');
  return Buffer.concat([head, json, binHead, ...parts]);
}
