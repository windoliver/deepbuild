import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { encodePng } from '../../423/helpers.ts';
import {
  ASSET, DARK_SKY, PLAIN_LOOK, SAMPLE_VIEWS, frameAt, framesOf, inside, insideAt, isObject, orthoCamera, readIds, readLinear, runGpu, sampleDoc, sceneAsset,
  sessionDoc, sha256, shown, sun, view3dCall, writeJson,
  type Fetched, type GpuPlanted, type Ids, type JsonObject, type JsonValue, type Linear,
} from '../../428/helpers.ts';
import { fromSrgb, imageBytes, list, orthoPoint, orthoProject, type Ortho, type V3 } from '../../428/reference.ts';

export const ID = 'AC17 #435.e2fa10f4';
export const THICKNESS_FROM_SRGB = 'thickness_from_srgb' as string as GpuPlanted;
export const THICKNESS_INPUT = 'KHR_materials_volume/thicknessTexture';
const TOLERANCE = 0.02;
const FLOOR = 0.02;
const MARGIN = 2;

interface Drawn { linear: Linear; ids: Ids; maps: JsonObject[] | null }
export function draw(bin: string, out: string, name: string, doc: JsonObject, view: Ortho, byHash: JsonObject, planted?: GpuPlanted): Drawn {
  const call = { ...view3dCall({ doc: writeJson(out, name, doc), look: PLAIN_LOOK, size: view.size, targets: ['linear', 'ids'] }), ...byHash, receipt: true };
  const [reply] = runGpu(bin, out, [call], planted);
  const frame = frameAt(framesOf(reply!, name), 0, name);
  const receipt = reply!['receipt'];
  const maps = isObject(receipt) && Array.isArray(receipt['maps']) ? (receipt['maps'].filter(isObject) as JsonObject[]) : null;
  return { linear: readLinear(out, frame.linear, view.size, `${name}: linear`), ids: readIds(out, frame, `${name}: ids`), maps };
}

interface Compared { compared: number; off: number; worst: string }
function compareShifted(d: Drawn, a: string, b: string, dx: number, dy: number, keep: (x: number, y: number) => boolean = () => true): Compared {
  const result: Compared = { compared: 0, off: 0, worst: '' };
  let worst = 0;
  for (let y = 0; y < d.ids.height; y++) for (let x = 0; x < d.ids.width; x++) {
    if (d.ids.at(x, y) !== a || !keep(x, y) || !insideAt(d.ids, a, x, y, MARGIN) || !insideAt(d.ids, b, x + dx, y + dy, MARGIN)) continue;
    const p = d.linear.at(x, y); const q = d.linear.at(x + dx, y + dy);
    for (let c = 0; c < 3; c++) {
      const m = Math.max(p[c]!, q[c]!);
      if (m < FLOOR) continue;
      result.compared++;
      const rel = Math.abs(p[c]! - q[c]!) / m;
      if (rel > TOLERANCE) result.off++;
      if (rel > worst) { worst = rel; result.worst = `${(rel * 100).toFixed(1)}% at (${x}, ${y}) channel ${c}: ${p[c]!.toFixed(5)} against ${q[c]!.toFixed(5)}`; }
    }
  }
  return result;
}

function formatProblems(maps: JsonObject[] | null, sha: string, srgb: boolean, texture: string): string[] {
  if (!maps) return [`${texture}: the reply has no receipt.maps to name its format`];
  const rows = maps.filter((m) => m['sha256'] === sha);
  if (rows.length === 0) return [`${texture}: receipt.maps names no map with its SHA-256`];
  return rows.filter((m) => (typeof m['format'] === 'string' && m['format'].endsWith('-srgb')) !== srgb)
    .map((m) => `${texture}: receipt.maps holds it as ${shown(m['format'])}, ${srgb ? 'not an sRGB format' : 'an sRGB format'}; its role decodes ${srgb ? 'from sRGB' : 'as linear data'}`);
}

interface Role {
  role: string; slug: string; srgb: boolean; ext: string; key: string; level: number;
  texel: (v: number) => [number, number, number, number];
  constants: JsonObject; textured: JsonObject; factors: (decoded: number) => JsonObject;
}
const gray = (v: number): [number, number, number, number] => [v, v, v, 255];
const grayAlpha = (v: number): [number, number, number, number] => [v, v, v, v];
const ROLES: Role[] = [
  {
    role: 'iridescence thickness', slug: 'iridescence-thickness', srgb: false, ext: 'KHR_materials_iridescence', key: 'iridescenceThicknessTexture', level: 100, texel: gray,
    constants: { iridescenceFactor: 1, iridescenceIor: 1.3 },
    textured: { iridescenceThicknessMinimum: 100, iridescenceThicknessMaximum: 400 }, factors: (d) => ({ iridescenceThicknessMaximum: 100 + 300 * d }),
  },
  {
    role: 'clearcoat roughness', slug: 'clearcoat-roughness', srgb: false, ext: 'KHR_materials_clearcoat', key: 'clearcoatRoughnessTexture', level: 110, texel: gray,
    constants: { clearcoatFactor: 1 }, textured: { clearcoatRoughnessFactor: 1 }, factors: (d) => ({ clearcoatRoughnessFactor: d }),
  },
  {
    role: 'sheen roughness', slug: 'sheen-roughness', srgb: false, ext: 'KHR_materials_sheen', key: 'sheenRoughnessTexture', level: 120, texel: grayAlpha,
    constants: { sheenColorFactor: [1, 1, 1] }, textured: { sheenRoughnessFactor: 1 }, factors: (d) => ({ sheenRoughnessFactor: d }),
  },
  {
    role: 'anisotropy', slug: 'anisotropy', srgb: false, ext: 'KHR_materials_anisotropy', key: 'anisotropyTexture', level: 130, texel: (v) => [255, v, v, 255],
    constants: {}, textured: { anisotropyStrength: 1, anisotropyRotation: 0 }, factors: (d) => ({ anisotropyStrength: d, anisotropyRotation: Math.atan2(2 * d - 1, 1) }),
  },
  {
    role: 'specular strength', slug: 'specular-strength', srgb: false, ext: 'KHR_materials_specular', key: 'specularTexture', level: 140, texel: grayAlpha,
    constants: {}, textured: { specularFactor: 1 }, factors: (d) => ({ specularFactor: d }),
  },
  {
    role: 'sheen color', slug: 'sheen-color', srgb: true, ext: 'KHR_materials_sheen', key: 'sheenColorTexture', level: 150, texel: gray,
    constants: { sheenRoughnessFactor: 0.5 }, textured: { sheenColorFactor: [1, 1, 1] }, factors: (d) => ({ sheenColorFactor: [d, d, d] }),
  },
  {
    role: 'specular color', slug: 'specular-color', srgb: true, ext: 'KHR_materials_specular', key: 'specularColorTexture', level: 160, texel: gray,
    constants: {}, textured: { specularColorFactor: [1, 1, 1] }, factors: (d) => ({ specularColorFactor: [d, d, d] }),
  },
];
const decodedAs = (v: number, srgb: boolean): number => (srgb ? fromSrgb(v) : v / 255);
const STAND_INS = ['textured', 'right', 'wrong'] as const;
const nodeOf = (r: Role, s: (typeof STAND_INS)[number]): string => `${r.slug}-${s}`;
const pickOf = (node: string): string => `${ASSET}#${node}`;
const ROLE_SPACING = 1.2;
export const ROLES_VIEW: Ortho = { target: [0, 0, 0], viewWidth: 3 * ROLE_SPACING, size: [600, 1400] };
const rolePosition = (row: number, column: number): V3 => [(column - 1) * ROLE_SPACING, (3 - row) * ROLE_SPACING, 0];

function uvSphere(radius: number, rings: number, segments: number): { position: number[]; normal: number[]; uv: number[]; tangent: number[]; index: number[] } {
  const s = { position: [] as number[], normal: [] as number[], uv: [] as number[], tangent: [] as number[], index: [] as number[] };
  for (let i = 0; i <= rings; i++) for (let j = 0; j <= segments; j++) {
    const th = (Math.PI * i) / rings; const ph = (2 * Math.PI * j) / segments;
    const n = [Math.sin(th) * Math.cos(ph), Math.cos(th), Math.sin(th) * Math.sin(ph)];
    s.position.push(...n.map((c) => c * radius)); s.normal.push(...n); s.uv.push(j / segments, i / rings); s.tangent.push(-Math.sin(ph), 0, Math.cos(ph), 1);
  }
  const at = (i: number, j: number): number => i * (segments + 1) + j;
  for (let i = 0; i < rings; i++) for (let j = 0; j < segments; j++) s.index.push(at(i, j), at(i, j + 1), at(i + 1, j), at(i, j + 1), at(i + 1, j + 1), at(i + 1, j));
  return s;
}
const padded = (b: Buffer, fill: number): Buffer => Buffer.concat([b, Buffer.alloc((4 - (b.length % 4)) % 4, fill)]);
function glb(json: JsonObject, bin: Buffer): Buffer {
  const j = padded(Buffer.from(JSON.stringify(json)), 0x20); const b = padded(bin, 0);
  const head = Buffer.alloc(12); head.write('glTF', 0, 'latin1'); head.writeUInt32LE(2, 4); head.writeUInt32LE(12 + 8 + j.length + 8 + b.length, 8);
  const chunk = (type: number, body: Buffer): Buffer => { const h = Buffer.alloc(8); h.writeUInt32LE(body.length, 0); h.writeUInt32LE(type, 4); return Buffer.concat([h, body]); };
  return Buffer.concat([head, chunk(0x4e4f534a, j), chunk(0x004e4942, b)]);
}

interface RoleFixture { bytes: Buffer; sha: string; path: string; images: Map<string, { index: number; sha: string }> }
export function writeRoleFixture(out: string): RoleFixture {
  const sphere = uvSphere(0.45, 48, 96);
  const parts: Buffer[] = []; const views: JsonObject[] = []; let offset = 0;
  const view = (b: Buffer): number => { const p = padded(b, 0); views.push({ buffer: 0, byteOffset: offset, byteLength: b.length }); parts.push(p); offset += p.length; return views.length - 1; };
  const floats = (a: number[]): Buffer => { const b = Buffer.alloc(a.length * 4); a.forEach((v, i) => b.writeFloatLE(v, i * 4)); return b; };
  const u32 = (a: number[]): Buffer => { const b = Buffer.alloc(a.length * 4); a.forEach((v, i) => b.writeUInt32LE(v, i * 4)); return b; };
  const count = sphere.position.length / 3;
  const accessors: JsonObject[] = [
    { bufferView: view(floats(sphere.position)), componentType: 5126, count, type: 'VEC3', min: [-0.45, -0.45, -0.45], max: [0.45, 0.45, 0.45] },
    { bufferView: view(floats(sphere.normal)), componentType: 5126, count, type: 'VEC3' },
    { bufferView: view(floats(sphere.uv)), componentType: 5126, count, type: 'VEC2' },
    { bufferView: view(floats(sphere.tangent)), componentType: 5126, count, type: 'VEC4' },
    { bufferView: view(u32(sphere.index)), componentType: 5125, count: sphere.index.length, type: 'SCALAR' },
  ];
  const images: JsonObject[] = []; const imageShas = new Map<string, { index: number; sha: string }>();
  const materials: JsonObject[] = []; const meshes: JsonObject[] = []; const nodes: JsonObject[] = [];
  const base = { pbrMetallicRoughness: { baseColorFactor: [0, 0, 0, 1], metallicFactor: 0, roughnessFactor: 0.4 } };
  for (const [row, r] of ROLES.entries()) {
    const png = encodePng(16, 16, () => r.texel(r.level));
    images.push({ name: r.slug, mimeType: 'image/png', bufferView: view(png) });
    imageShas.set(r.slug, { index: images.length - 1, sha: sha256(png) });
    const bodies: Record<(typeof STAND_INS)[number], JsonObject> = {
      textured: { ...r.constants, ...r.textured, [r.key]: { index: images.length - 1 } },
      right: { ...r.constants, ...r.factors(decodedAs(r.level, r.srgb)) },
      wrong: { ...r.constants, ...r.factors(decodedAs(r.level, !r.srgb)) },
    };
    for (const [column, s] of STAND_INS.entries()) {
      materials.push({ name: nodeOf(r, s), ...base, extensions: { [r.ext]: bodies[s] } });
      meshes.push({ name: nodeOf(r, s), primitives: [{ attributes: { POSITION: 0, NORMAL: 1, TEXCOORD_0: 2, TANGENT: 3 }, indices: 4, material: materials.length - 1 }] });
      nodes.push({ name: nodeOf(r, s), mesh: meshes.length - 1, translation: rolePosition(row, column) });
    }
  }
  const bin = Buffer.concat(parts);
  const json: JsonObject = {
    asset: { version: '2.0', generator: 'deepbuild #435 acceptance, lobe textures by role' },
    extensionsUsed: [...new Set(ROLES.map((r) => r.ext))],
    scene: 0, scenes: [{ nodes: nodes.map((_, i) => i) }], nodes, meshes, materials,
    textures: ROLES.map((_, i) => ({ sampler: 0, source: i })), samplers: [{ magFilter: 9729, minFilter: 9987, wrapS: 10497, wrapT: 10497 }], images,
    accessors, bufferViews: views, buffers: [{ byteLength: bin.length }],
  };
  const bytes = glb(json, bin);
  const sha = sha256(bytes); const path = join(out, sha);
  writeFileSync(path, bytes);
  return { bytes, sha, path, images: imageShas };
}

export const MADE_HERE: JsonObject = { id: 'CC0-1.0', terms: 'https://creativecommons.org/publicdomain/zero/1.0/legalcode', shareable: true, credit: 'Made by the #435 acceptance suite' };
export function rolesDoc(sha: string): JsonObject {
  return sessionDoc('lobe-textures-by-role', ROLES_VIEW.size, { cam: orthoCamera(ROLES_VIEW), sky: DARK_SKY, [ASSET]: sceneAsset(sha), sun: sun(10, [-35, 30, 0]) });
}

export function roleProblems(d: Drawn, fx: RoleFixture): string[] {
  const problems: string[] = [];
  const dx = Math.round(ROLE_SPACING * (ROLES_VIEW.size[0] / ROLES_VIEW.viewWidth));
  for (const r of ROLES) {
    const img = fx.images.get(r.slug)!;
    const texture = `fixture material ${nodeOf(r, 'textured')}, ${r.ext}/${r.key} (the ${r.role} texture, image ${img.index}, ${img.sha})`;
    problems.push(...formatProblems(d.maps, img.sha, r.srgb, texture));
    const held = compareShifted(d, pickOf(nodeOf(r, 'textured')), pickOf(nodeOf(r, 'right')), dx, 0);
    const control = compareShifted(d, pickOf(nodeOf(r, 'right')), pickOf(nodeOf(r, 'wrong')), dx, 0);
    const want = r.srgb ? 'from sRGB' : 'as linear data';
    console.log(`${ID}: ${r.role}: textured against ${want} ${held.off}/${held.compared} off (worst ${held.worst || 'none'}); ${want} against the other decode ${control.off}/${control.compared} off`);
    if (held.compared < 200) problems.push(`${texture}: only ${held.compared} channel values of its sphere and its factor twin are bright enough to compare (200 needed)`);
    if (held.off > 0) problems.push(`${texture}: draws off the sphere whose factor is the texel decoded ${want} on ${held.off} of ${held.compared} channel values, worst ${held.worst}`);
    if (control.off < Math.max(50, 0.1 * control.compared)) problems.push(`${r.role}: the factor twins at the linear and the sRGB decode of texel ${r.level} differ on only ${control.off} of ${control.compared} channel values, so this drawing can't show the texture's decode`);
  }
  return problems;
}

interface Column { label: string; node: string; x: number; half: number }
export function attenuationProblems(bin: string, out: string, f: Fetched, planted?: GpuPlanted): string[] {
  const sv = SAMPLE_VIEWS.AttenuationTest;
  const g = f.gltf;
  const nodes = list(g, 'nodes'); const meshes = list(g, 'meshes'); const accessors = list(g, 'accessors'); const textures = list(g, 'textures'); const images = list(g, 'images');
  const materials = list(g, 'materials');
  const mi = materials.findIndex((m) => isObject(((m['extensions'] as JsonObject | undefined)?.['KHR_materials_volume'] as JsonObject | undefined)?.['thicknessTexture']));
  const ti = ((((materials[mi]!['extensions'] as JsonObject)['KHR_materials_volume'] as JsonObject)['thicknessTexture'] as JsonObject)['index']) as number;
  const ii = textures[ti]!['source'] as number;
  const imageSha = sha256(imageBytes(g, ii));
  const texture = `AttenuationTest material ${String(materials[mi]!['name'])} (#${mi}), ${THICKNESS_INPUT} (texture ${ti}, image ${ii} ${String(images[ii]!['name'])}, ${imageSha})`;
  const translation = (n: JsonObject): number[] => (n['translation'] as number[] | undefined) ?? [0, 0, 0];
  const row = nodes.find((n) => n['name'] === 'R3_Block_Row')!;
  const columns: Column[] = nodes.filter((n) => String(n['name']).startsWith('R2_Block_')).map((n) => {
    const pos = accessors[(((meshes[n['mesh'] as number]!['primitives'] as JsonValue[])[0] as JsonObject)['attributes'] as JsonObject)['POSITION'] as number]!;
    return { label: String(n['name']).slice('R2_Block_'.length), node: String(n['name']), x: translation(n)[0]!, half: (pos['max'] as number[])[0]! };
  });
  const r2y = translation(nodes.find((n) => n['name'] === columns[0]!.node)!)[1]!;
  const dy = Math.round(orthoProject(sv.view, [0, r2y, 0])[1] - orthoProject(sv.view, [0, translation(row)[1]!, 0])[1]);
  const d = draw(bin, out, `attenuation-${planted ?? 'shipped'}`, sampleDoc(f, sv), sv.view, { assets: f.assets, uris: f.uris, licenses: f.licenses }, planted);
  const problems = formatProblems(d.maps, imageSha, false, texture);
  const rowPick = pickOf('R3_Block_Row');
  for (const c of columns) {
    const s = compareShifted(d, rowPick, pickOf(c.node), 0, dy, (x, y) => Math.abs(orthoPoint(sv.view, x + 0.5, y + 0.5, 0)[0] - c.x) <= c.half);
    console.log(`${ID}${planted ? ` (planted ${planted})` : ''}: AttenuationTest column ${c.label}: R3 against ${c.node} ${s.off}/${s.compared} off (worst ${s.worst || 'none'})`);
    if (s.compared < 50) problems.push(`${texture}: the ${c.label} column's block shows on only ${s.compared} channel values beside ${c.node} (50 needed)`);
    if (s.off > 0) problems.push(`${texture}: the ${c.label} column's block draws off ${c.node}, whose thickness factor the texel encodes, on ${s.off} of ${s.compared} channel values, worst ${s.worst}`);
  }
  const red = (c: Column): number => { const px = inside(d.ids, pickOf(c.node), MARGIN); return px.reduce((sum, [x, y]) => sum + d.linear.at(x, y)[0], 0) / Math.max(px.length, 1); };
  const [thin, thick] = [columns.reduce((a, b) => (a.half < b.half ? a : b)), columns.reduce((a, b) => (a.half > b.half ? a : b))];
  if (!(red(thick) < 0.5 * red(thin))) problems.push(`AttenuationTest's R2 blocks don't show their thickness (red ${red(thin).toFixed(4)} at ${thin.label}, ${red(thick).toFixed(4)} at ${thick.label}), so this drawing can't show ${THICKNESS_INPUT}'s decode`);
  return problems;
}
