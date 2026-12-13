import { createHash } from 'node:crypto';
import { glbOf, readGlb, solidPng } from './glb.ts';
import type { Line } from './helpers.ts';

const pad4 = (b: Buffer): Buffer => Buffer.concat([b, Buffer.alloc((4 - (b.length % 4)) % 4)]);

function inputValue(mtlx: string, name: string, fallback: number[]): number[] {
  const found = new RegExp(`<input[^>]*name="${name}"[^>]*value="([^"]+)"`).exec(mtlx);
  return found ? found[1]!.split(',').map(Number) : fallback;
}

export function bakesLinearValuesIntoTheSrgbBaseColorMap(body: Line): Line {
  const params = (body.params ?? {}) as Line;
  const size = Number(params.size ?? 1024);
  const mtlx = Buffer.from(String(body.inputs?.file ?? ''), 'base64').toString('utf8');
  const ontos = ([] as string[]).concat(body.inputs?.onto ?? []).map((o) => Buffer.from(o, 'base64'));
  const onto = ontos.find((o) => createHash('sha256').update(o).digest('hex') === params.onto) ?? ontos[0];
  if (!onto) throw Error('no onto mesh was sent');
  const [r, g, b] = inputValue(mtlx, 'base_color', [0.8, 0.8, 0.8]);
  const [metalness] = inputValue(mtlx, 'metalness', [0]);
  const [roughness] = inputValue(mtlx, 'specular_roughness', [0.2]);
  const linearCodes = [r!, g!, b!].map((v) => Math.round(v * 255)) as [number, number, number];
  const baseColor = solidPng(size, linearCodes);
  const metallicRoughness = solidPng(size, [0, Math.round(roughness! * 255), Math.round(metalness! * 255)]);

  const { json, bin } = readGlb(onto);
  const head = pad4(bin);
  const colorAt = head.length;
  const mrAt = colorAt + pad4(baseColor).length;
  const out = Buffer.concat([head, pad4(baseColor), pad4(metallicRoughness)]);
  const views = [...(json.bufferViews ?? []), { buffer: 0, byteOffset: colorAt, byteLength: baseColor.length }, { buffer: 0, byteOffset: mrAt, byteLength: metallicRoughness.length }];
  const images = [...(json.images ?? []), { bufferView: views.length - 2, mimeType: 'image/png' }, { bufferView: views.length - 1, mimeType: 'image/png' }];
  const textures = [...(json.textures ?? []), { source: images.length - 2 }, { source: images.length - 1 }];
  const materials = [...(json.materials ?? []), {
    name: String(params.material ?? 'baked'),
    pbrMetallicRoughness: { baseColorTexture: { index: textures.length - 2 }, metallicRoughnessTexture: { index: textures.length - 1 }, metallicFactor: 1, roughnessFactor: 1 },
  }];
  const meshes = (json.meshes ?? []).map((m: Line) => ({ ...m, primitives: m.primitives.map((p: Line) => ({ ...p, material: materials.length - 1 })) }));
  const glb = glbOf({ ...json, buffers: [{ byteLength: out.length }], bufferViews: views, images, textures, materials, meshes }, out);
  const dropped = /<input[^>]*name="subsurface"/.test(mtlx) ? [{ name: 'subsurface', why: 'glTF metallic-roughness holds no subsurface' }] : [];
  return { outputs: { mesh: glb.toString('base64'), receipt: Buffer.from(JSON.stringify({ dropped })).toString('base64') } };
}
