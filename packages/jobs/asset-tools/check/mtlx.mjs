import { readGlb } from '../mesh/gltf.mjs';
import { decodePng } from '../mesh/png.mjs';

const TRANSLATION = {
  base: 1, base_color: [0.8, 0.8, 0.8], metalness: 0, specular: 1, specular_color: [1, 1, 1], specular_anisotropy: 0, specular_rotation: 0,
  specular_roughness: 0.2, specular_IOR: 1.5, transmission: 0, transmission_color: [1, 1, 1], transmission_depth: 0, transmission_dispersion: 0,
  sheen: 0, sheen_color: [1, 1, 1], sheen_roughness: 0.3, coat: 0, coat_color: [0, 0, 0], coat_roughness: 0.1, emission: 0, emission_color: [1, 1, 1],
  normal: null, tangent: null, opacity: [1, 1, 1], thin_walled: false, thin_film_thickness: 0, thin_film_IOR: 1.5,
};
const UNTRANSLATED = {
  diffuse_roughness: 0, transmission_scatter: [0, 0, 0], transmission_scatter_anisotropy: 0, transmission_extra_roughness: 0,
  subsurface: 0, subsurface_color: [1, 1, 1], subsurface_radius: [1, 1, 1], subsurface_scale: 1, subsurface_anisotropy: 0,
  coat_anisotropy: 0, coat_rotation: 0, coat_IOR: 1.5, coat_normal: null, coat_affect_color: 0, coat_affect_roughness: 0,
};
const GLTF_PBR = { base_color: [1, 1, 1], metallic: 1, roughness: 1, emissive: [0, 0, 0], emissive_strength: 1, alpha: 1 };
const LUMA = [0.2722287, 0.6740818, 0.0536895];
const RGB = ['red', 'green', 'blue'];

const toLinear = (v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const toSrgb = (v) => (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055);
const TRANSFER = { sRGB: { decode: toLinear, encode: toSrgb }, linear: { decode: (v) => v, encode: (v) => v } };

function elements(xml) {
  const root = { children: [], attrs: {} };
  const stack = [root];
  const text = xml.replace(/<!--[\s\S]*?-->/g, '').replace(/<\?[\s\S]*?\?>/g, '');
  for (const [, close, name, rest, selfClose] of text.matchAll(/<(\/?)([\w:.-]+)((?:\s+[\w:.-]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>/g)) {
    if (close) { if (stack.length > 1) stack.pop(); continue; }
    const attrs = Object.fromEntries([...rest.matchAll(/([\w:.-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)].map((m) => [m[1], (m[2] ?? m[3]).replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&')]));
    const el = { tag: name, attrs, children: [], parent: stack.at(-1) };
    stack.at(-1).children.push(el);
    if (!selfClose) stack.push(el);
  }
  return root;
}

const filePrefix = (el) => (el ? el.attrs.fileprefix ?? filePrefix(el.parent) : '');
const descendants = (el) => el.children.flatMap((c) => [c, ...descendants(c)]);

export function filesNamed(mtlx) {
  return descendants(elements(Buffer.from(mtlx).toString('utf8'))).flatMap((e) => {
    if (e.tag === 'input' && e.attrs.type === 'filename' && e.attrs.value) return [{ what: 'image', uri: `${filePrefix(e)}${e.attrs.value}` }];
    return e.tag === 'xi:include' && e.attrs.href ? [{ what: 'included document', uri: e.attrs.href }] : [];
  });
}

const colourSpace = (el) => (el ? el.attrs.colorspace ?? colourSpace(el.parent) : undefined);
const wired = (input) => ['nodename', 'nodegraph', 'output', 'interfacename'].some((a) => a in input.attrs);

function shaderOf(mtlx, name) {
  const doc = elements(Buffer.from(mtlx).toString('utf8')).children.find((e) => e.tag === 'materialx');
  if (!doc) throw Error('the .mtlx file holds no materialx element');
  const top = doc.children;
  const material = top.find((e) => e.attrs.name === name && e.attrs.type === 'material');
  if (!material) throw Error(`the .mtlx file holds no material named ${name}; it holds ${top.filter((e) => e.attrs.type === 'material').map((e) => e.attrs.name).join(', ') || 'none'}`);
  const link = material.children.find((i) => i.tag === 'input' && i.attrs.name === 'surfaceshader');
  const shader = link && top.find((e) => e.attrs.name === link.attrs.nodename);
  if (!shader) throw Error(`the material ${name} names no surface shader node at the document's top level`);
  return { shader, images: imagesOf(shader, top) };
}

function imagesOf(node, top, seen = new Set()) {
  if (!node || seen.has(node)) return [];
  seen.add(node);
  return node.children.filter((c) => c.tag === 'input').flatMap((input) => {
    const files = input.attrs.type === 'filename' && input.attrs.value ? [`${filePrefix(input)}${input.attrs.value}`] : [];
    const graph = input.attrs.nodegraph ? top.find((e) => e.tag === 'nodegraph' && e.attrs.name === input.attrs.nodegraph) : undefined;
    const scope = graph ? graph.children : node.parent?.tag === 'nodegraph' ? node.parent.children : top;
    const out = graph && graph.children.find((o) => o.tag === 'output' && o.attrs.name === (input.attrs.output ?? 'out'));
    const upstream = input.attrs.nodename ? scope.find((e) => e.attrs.name === input.attrs.nodename) : out ? graph.children.find((e) => e.attrs.name === out.attrs.nodename) : undefined;
    const outer = input.attrs.interfacename && node.parent?.tag === 'nodegraph' ? node.parent.children.find((e) => e.tag === 'input' && e.attrs.name === input.attrs.interfacename) : undefined;
    return [...files, ...imagesOf(upstream, top, seen), ...(outer ? imagesOf({ children: [outer], parent: node.parent.parent }, top, seen) : [])];
  });
}

function valuesOf(shader) {
  const constant = {};
  const set = new Set();
  for (const input of shader.children.filter((c) => c.tag === 'input')) {
    const name = input.attrs.name;
    set.add(name);
    if (wired(input) || input.attrs.value === undefined) continue;
    const raw = input.attrs.value.split(',').map((v) => v.trim());
    const space = input.attrs.type === 'color3' ? colourSpace(input) : undefined;
    if (raw.length === 1) constant[name] = raw[0] === 'true' ? true : raw[0] === 'false' ? false : Number(raw[0]);
    else if (space === undefined || /^lin_rec709/.test(space) || space === 'srgb_texture') constant[name] = raw.map(Number).map((v) => (space === 'srgb_texture' ? toLinear(v) : v));
  }
  return { constant, set };
}

const mix = (fg, bg, t) => bg.map((b, i) => b * (1 - t) + fg[i] * t);

function expectedFromStandardSurface(constant, set) {
  const known = (...names) => names.every((n) => !set.has(n) || n in constant);
  const v = (n) => constant[n] ?? TRANSLATION[n];
  const want = {};
  if (known('base', 'base_color', 'coat', 'coat_color', 'transmission', 'transmission_color', 'transmission_depth')) {
    const scaled = v('base_color').map((c) => c * v('base'));
    const coated = scaled.map((c, i) => c * mix(v('coat_color'), [1, 1, 1], v('coat'))[i]);
    const base = v('coat_color').reduce((s, c) => s + c, 0) === 0 ? scaled : coated;
    const through = v('transmission_depth') > 0 ? [1, 1, 1] : v('transmission_color');
    want.base_color = mix(through, base, v('transmission') ** 2);
  }
  if (known('metalness')) want.metallic = v('metalness');
  if (known('specular_roughness', 'specular_anisotropy')) {
    const sqr = Math.min(Math.max(v('specular_roughness') ** 2, 1.1920929e-7), 1);
    const aspect = v('specular_anisotropy') > 0 ? Math.sqrt(1 - Math.min(Math.max(v('specular_anisotropy'), 0), 0.98)) : 1;
    want.roughness = Math.sqrt(sqr * aspect);
  }
  if (known('emission', 'emission_color')) want.emissive = v('emission_color').map((c) => c * v('emission'));
  if (known('opacity')) want.alpha = v('opacity').reduce((s, c, i) => s + c * LUMA[i], 0);
  if (known('specular_IOR')) want.ior = v('specular_IOR');
  if (known('transmission')) want.transmission = v('transmission');
  if (known('coat', 'coat_color', 'coat_roughness') && v('coat_color').reduce((s, c) => s + c, 0) === 0) Object.assign(want, { clearcoat: v('coat'), clearcoat_roughness: v('coat_roughness') });
  return want;
}

const EXTENSIONS = [
  ['ior', 'KHR_materials_ior', 'ior', 1.5],
  ['transmission', 'KHR_materials_transmission', 'transmissionFactor', 0],
  ['clearcoat', 'KHR_materials_clearcoat', 'clearcoatFactor', 0],
  ['clearcoat_roughness', 'KHR_materials_clearcoat', 'clearcoatRoughnessFactor', 0],
];

function extensionsFound(material, want) {
  const asked = EXTENSIONS.filter(([n]) => want[n] !== undefined && (n !== 'clearcoat_roughness' || want.clearcoat > 0));
  return asked.flatMap(([n, ext, field, none]) => {
    const has = material.extensions?.[ext]?.[field] ?? none;
    return Math.abs(has - want[n]) > 1e-4 ? [`${ext}'s ${field} is ${+has.toFixed(4)}, where the source's translation gives ${+want[n].toFixed(4)}`] : [];
  });
}

function expectedFromGltfPbr(constant, set) {
  const known = (...names) => names.every((n) => !set.has(n) || n in constant);
  const v = (n) => constant[n] ?? GLTF_PBR[n];
  const want = {};
  if (known('base_color')) want.base_color = v('base_color');
  if (known('metallic')) want.metallic = v('metallic');
  if (known('roughness')) want.roughness = v('roughness');
  if (known('emissive', 'emissive_strength')) want.emissive = v('emissive').map((c) => c * v('emissive_strength'));
  if (known('alpha')) want.alpha = v('alpha');
  return want;
}

function dropsOf(shader, constant, set) {
  if (shader.tag !== 'standard_surface') return [];
  const same = (a, b) => (Array.isArray(b) ? Array.isArray(a) && a.every((x, i) => Math.abs(x - b[i]) < 1e-6) : a === b);
  return Object.entries(UNTRANSLATED).filter(([n, d]) => set.has(n) && (!(n in constant) || !same(constant[n], d))).map(([n]) => n);
}

function imageOf(json, bin, info, map) {
  if (!info) return { texels: null };
  if ((info.texCoord ?? 0) !== 0) throw Error(`the ${map} reads uv${info.texCoord}, not uv0`);
  const source = json.textures?.[info.index]?.source;
  const view = json.bufferViews?.[json.images?.[source]?.bufferView];
  if (!view) throw Error(`the ${map} names no image the .glb holds`);
  const bytes = bin.subarray(view.byteOffset ?? 0, (view.byteOffset ?? 0) + view.byteLength);
  try { return { texels: decodePng(bytes), image: source }; } catch (e) { throw Error(`the ${map} (image ${source}) can't be read: ${e.message}`); }
}

function oneStepOff(read, want, transfer) {
  const { decode, encode } = TRANSFER[transfer];
  const code = Math.min(255, Math.max(0, Math.round(encode(Math.min(1, Math.max(0, want))) * 255)));
  return read < decode(Math.max(0, code - 1) / 255) - 1e-6 || read > decode(Math.min(255, code + 1) / 255) + 1e-6;
}

function compare(found, what, map, transfer, texels, channel, scale, want) {
  const label = `${map}${texels.image === undefined ? ` (no map, its factor ${scale})` : ` (image ${texels.image})`}`;
  if (scale <= 0) {
    if (want > TRANSFER[transfer].decode(1 / 255) + 1e-6) found.push(`the ${label} reads ${what} as 0, where the material's ${what} is ${want.toFixed(3)} in linear`);
    return;
  }
  const target = want / scale;
  const t = texels.texels;
  const reads = t ? Array.from({ length: t.width * t.height }, (_, i) => TRANSFER[transfer].decode(t.data[i * 4 + channel] / 255)) : [1];
  const worst = reads.reduce((w, r, i) => (Math.abs(r - target) > Math.abs(reads[w] - target) ? i : w), 0);
  if (oneStepOff(reads[worst], target, transfer)) {
    const at = t ? ` at texel (${worst % t.width}, ${Math.floor(worst / t.width)})` : '';
    found.push(`the ${label} reads ${what} as ${(reads[worst] * scale).toFixed(3)}${at}, where the material's ${what} is ${want.toFixed(3)} in linear: more than one 8-bit step of its ${transfer} encoding off`);
  }
}

function materialFound(json, bin, material, want) {
  const found = [];
  const pbr = material.pbrMetallicRoughness ?? {};
  const read = (info, map) => { try { return imageOf(json, bin, info, map); } catch (e) { found.push(e.message); return null; } };
  const base = read(pbr.baseColorTexture, 'base color map');
  const factor = pbr.baseColorFactor ?? [1, 1, 1, 1];
  if (base && want.base_color) want.base_color.forEach((w, i) => compare(found, `base color ${RGB[i]}`, 'base color map', 'sRGB', base, i, factor[i], w));
  if (base && want.alpha !== undefined && material.alphaMode && material.alphaMode !== 'OPAQUE') compare(found, 'alpha', 'base color map', 'linear', base, 3, factor[3], want.alpha);
  else if (want.alpha !== undefined && Math.abs(want.alpha - 1) > 1e-6) found.push(`the material is opaque, where the source's opacity reads alpha ${want.alpha.toFixed(3)}`);
  const mr = read(pbr.metallicRoughnessTexture, 'metallic-roughness map');
  if (mr && want.roughness !== undefined) compare(found, 'roughness', 'metallic-roughness map', 'linear', mr, 1, pbr.roughnessFactor ?? 1, want.roughness);
  if (mr && want.metallic !== undefined) compare(found, 'metallic', 'metallic-roughness map', 'linear', mr, 2, pbr.metallicFactor ?? 1, want.metallic);
  const em = read(material.emissiveTexture, 'emissive map');
  const strength = material.extensions?.KHR_materials_emissive_strength?.emissiveStrength ?? 1;
  const ef = material.emissiveFactor ?? [0, 0, 0];
  if (em && want.emissive) want.emissive.forEach((w, i) => compare(found, `emission ${RGB[i]}`, 'emissive map', 'sRGB', em, i, ef[i] * strength, w));
  return [...found, ...extensionsFound(material, want)];
}

function withoutUv0(glb, what) {
  return (glb.json.meshes ?? []).flatMap((mesh, m) => (mesh.primitives ?? []).flatMap((p, i) => (p.attributes?.TEXCOORD_0 === undefined
    ? [`${what}: the mesh ${mesh.name ? `"${mesh.name}"` : m} has no uv0 (TEXCOORD_0) on its primitive ${i}, so no map can be baked onto it`] : [])));
}

export function materialHolds(params, inputs, out, receiptBytes) {
  const found = [];
  const onto = inputs.onto ?? [];
  if (!onto.length) found.push('the job names no mesh to bake onto (input onto)');
  onto.forEach((bytes, i) => {
    try { found.push(...withoutUv0(readGlb(bytes), `the onto mesh ${typeof params.onto === 'string' && onto.length === 1 ? params.onto : i}`)); } catch (e) { found.push(`the onto mesh ${i} can't be read: ${e.message}`); }
  });
  let shader;
  let images;
  try { ({ shader, images } = shaderOf(inputs.file ?? [], String(params.material ?? ''))); } catch (e) { return [...found, `the source can't be read: ${e.message}`]; }
  const side = new Set(Array.isArray(params.side) ? params.side.map(String) : []);
  for (const uri of new Set(images)) if (!side.has(uri)) found.push(`the material ${params.material} names the image ${uri}, which no side file holds`);
  const { constant, set } = valuesOf(shader);
  if (shader.tag !== 'standard_surface' && shader.tag !== 'gltf_pbr') return [...found, `the material ${params.material}'s shader is ${shader.tag}, which no translation to glTF's metallic-roughness model reads`];
  const want = shader.tag === 'standard_surface' ? expectedFromStandardSurface(constant, set) : expectedFromGltfPbr(constant, set);
  found.push(...withoutUv0(out, 'the mesh output'));
  const used = new Set();
  (out.json.meshes ?? []).forEach((mesh, m) => (mesh.primitives ?? []).forEach((p, i) => {
    if (out.json.materials?.[p.material] === undefined) found.push(`the mesh output's mesh ${mesh.name ? `"${mesh.name}"` : m} primitive ${i} carries no material`);
    else used.add(p.material);
  }));
  for (const index of used) found.push(...materialFound(out.json, out.bin, out.json.materials[index], want).map((f) => `material ${index}: ${f}`));
  let receipt = {};
  try { receipt = JSON.parse(Buffer.from(receiptBytes ?? []).toString('utf8') || '{}'); } catch { found.push('the receipt isn\'t JSON'); }
  const listed = new Set((Array.isArray(receipt.dropped) ? receipt.dropped : []).map((d) => d?.name));
  for (const name of dropsOf(shader, constant, set)) if (!listed.has(name)) found.push(`the receipt's dropped doesn't list ${name}, which the source sets and glTF can't hold`);
  return found;
}
