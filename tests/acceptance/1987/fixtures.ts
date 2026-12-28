import { crc32 } from 'node:zlib';

export type Json = { [key: string]: any };
export type Vec3 = [number, number, number];
export interface Box { min: Vec3; max: Vec3 }

const QUADS = [[0, 4, 6, 2], [1, 3, 7, 5], [0, 1, 5, 4], [2, 6, 7, 3], [0, 2, 3, 1], [4, 5, 7, 6]];
export function boxCorners({ min, max }: Box): Vec3[] {
  return Array.from({ length: 8 }, (_, i) => [i & 1 ? max[0] : min[0], i & 2 ? max[1] : min[1], i & 4 ? max[2] : min[2]] as Vec3);
}
export const boxQuads = (): number[][] => QUADS.map((q) => [...q]);
export const boxTriangles = (): number[] => QUADS.flatMap(([a, b, c, d]) => [a!, b!, c!, a!, c!, d!]);

export function zip(entries: { name: string; bytes: Uint8Array | string }[]): Buffer {
  const locals: Buffer[] = [];
  const central: Buffer[] = [];
  let offset = 0;
  for (const e of entries) {
    const name = Buffer.from(e.name, 'utf8');
    const data = Buffer.from(e.bytes);
    const crc = crc32(data);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0x21, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(data.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(name.length, 26);
    const head = Buffer.alloc(46);
    head.writeUInt32LE(0x02014b50, 0);
    head.writeUInt16LE(20, 4);
    head.writeUInt16LE(20, 6);
    head.writeUInt16LE(0x21, 14);
    head.writeUInt32LE(crc, 16);
    head.writeUInt32LE(data.length, 20);
    head.writeUInt32LE(data.length, 24);
    head.writeUInt16LE(name.length, 28);
    head.writeUInt32LE(offset, 42);
    locals.push(local, name, data);
    central.push(head, name);
    offset += local.length + name.length + data.length;
  }
  const directory = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(directory.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, directory, end]);
}

const numbers = (values: number[]) => values.map((v) => String(v)).join(' ');

function colladaBoxGeometry(id: string, box: Box, material?: string): string {
  const corners = boxCorners(box).flat();
  const uv = material !== undefined;
  const p = QUADS.flatMap(([a, b, c, d]) => (uv ? [a, 0, b, 1, c, 2, a, 0, c, 2, d, 3] : [a, b, c, a, c, d]));
  return [
    `<geometry id="${id}-mesh" name="${id}"><mesh>`,
    `<source id="${id}-positions"><float_array id="${id}-positions-array" count="24">${numbers(corners)}</float_array><technique_common><accessor source="#${id}-positions-array" count="8" stride="3"><param name="X" type="float"/><param name="Y" type="float"/><param name="Z" type="float"/></accessor></technique_common></source>`,
    uv ? `<source id="${id}-uvs"><float_array id="${id}-uvs-array" count="8">0 0 1 0 1 1 0 1</float_array><technique_common><accessor source="#${id}-uvs-array" count="4" stride="2"><param name="S" type="float"/><param name="T" type="float"/></accessor></technique_common></source>` : '',
    `<vertices id="${id}-vertices"><input semantic="POSITION" source="#${id}-positions"/></vertices>`,
    `<triangles count="12"${uv ? ` material="${material}"` : ''}><input semantic="VERTEX" source="#${id}-vertices" offset="0"/>${uv ? `<input semantic="TEXCOORD" source="#${id}-uvs" offset="1" set="0"/>` : ''}<p>${numbers(p as number[])}</p></triangles>`,
    '</mesh></geometry>',
  ].join('\n');
}

const colladaAsset = (author: string) => `<asset><contributor><author>${author}</author></contributor><created>2026-12-08T00:00:00Z</created><modified>2026-12-08T00:00:00Z</modified><unit name="centimeter" meter="0.01"/><up_axis>Z_UP</up_axis></asset>`;

export const CUBE_CM: Box = { min: [-50, -50, 0], max: [50, 50, 100] };

export function colladaCubeCentimetresZUp(author = 'fixture', image?: string): Buffer {
  const textured = image !== undefined;
  return Buffer.from([
    '<?xml version="1.0" encoding="utf-8"?>',
    '<COLLADA xmlns="http://www.collada.org/2005/11/COLLADASchema" version="1.4.1">',
    colladaAsset(author),
    textured ? `<library_images><image id="brick-image" name="brick"><init_from>${image}</init_from></image></library_images>` : '',
    textured ? '<library_effects><effect id="brick-effect"><profile_COMMON><newparam sid="brick-surface"><surface type="2D"><init_from>brick-image</init_from></surface></newparam><newparam sid="brick-sampler"><sampler2D><source>brick-surface</source></sampler2D></newparam><technique sid="common"><lambert><diffuse><texture texture="brick-sampler" texcoord="UVMap"/></diffuse></lambert></technique></profile_COMMON></effect></library_effects>' : '',
    textured ? '<library_materials><material id="brick-material" name="brick"><instance_effect url="#brick-effect"/></material></library_materials>' : '',
    `<library_geometries>${colladaBoxGeometry('cube', CUBE_CM, textured ? 'brick' : undefined)}</library_geometries>`,
    '<library_visual_scenes><visual_scene id="scene" name="scene"><node id="cube" name="cube"><instance_geometry url="#cube-mesh">',
    textured ? '<bind_material><technique_common><instance_material symbol="brick" target="#brick-material"><bind_vertex_input semantic="UVMap" input_semantic="TEXCOORD" input_set="0"/></instance_material></technique_common></bind_material>' : '',
    '</instance_geometry></node></visual_scene></library_visual_scenes>',
    '<scene><instance_visual_scene url="#scene"/></scene>',
    '</COLLADA>',
    '',
  ].join('\n'));
}

const KML = (href: string) => [
  '<?xml version="1.0" encoding="UTF-8"?>',
  '<kml xmlns="http://www.opengis.net/kml/2.2"><Placemark><name>cube</name><Model><altitudeMode>relativeToGround</altitudeMode>',
  '<Location><longitude>0</longitude><latitude>0</latitude><altitude>0</altitude></Location><Orientation><heading>0</heading><tilt>0</tilt><roll>0</roll></Orientation>',
  `<Scale><x>1</x><y>1</y><z>1</z></Scale><Link><href>${href}</href></Link></Model></Placemark></kml>`,
  '',
].join('\n');

export const kmzOf = (dae: Buffer): Buffer => zip([{ name: 'doc.kml', bytes: KML('models/cube.dae') }, { name: 'models/cube.dae', bytes: dae }]);

export const ARM_KINEMATICS = { model: 'arm-kinematics', joints: ['shoulder-joint', 'elbow-joint'] };
export function colladaRobotArm(): Buffer {
  return Buffer.from([
    '<?xml version="1.0" encoding="utf-8"?>',
    '<COLLADA xmlns="http://www.collada.org/2008/03/COLLADASchema" version="1.5.0">',
    colladaAsset('fixture'),
    '<library_geometries>',
    colladaBoxGeometry('base', { min: [-10, -10, 0], max: [10, 10, 10] }),
    colladaBoxGeometry('upper', { min: [-3, -3, 0], max: [3, 3, 40] }),
    '</library_geometries>',
    '<library_joints>',
    '<joint id="shoulder-joint" name="shoulder-joint"><revolute sid="axis"><axis>0 0 1</axis><limits><min>-90</min><max>90</max></limits></revolute></joint>',
    '<joint id="elbow-joint" name="elbow-joint"><revolute sid="axis"><axis>0 1 0</axis><limits><min>-45</min><max>120</max></limits></revolute></joint>',
    '</library_joints>',
    '<library_kinematics_models><kinematics_model id="arm-kinematics" name="arm-kinematics"><technique_common>',
    '<instance_joint url="#shoulder-joint" sid="shoulder"/><instance_joint url="#elbow-joint" sid="elbow"/>',
    '<link sid="arm-link-base" name="arm-link-base"><attachment_full joint="arm-kinematics/shoulder"><translate>0 0 10</translate>',
    '<link sid="arm-link-upper" name="arm-link-upper"><attachment_full joint="arm-kinematics/elbow"><translate>0 0 40</translate><link sid="arm-link-tip" name="arm-link-tip"/></attachment_full></link>',
    '</attachment_full></link>',
    '</technique_common></kinematics_model></library_kinematics_models>',
    '<library_kinematics_scenes><kinematics_scene id="arm-kinematics-scene"><instance_kinematics_model url="#arm-kinematics" sid="arm-kinematics-instance"/></kinematics_scene></library_kinematics_scenes>',
    '<library_visual_scenes><visual_scene id="scene" name="scene">',
    '<node id="arm-base" name="arm-base" sid="arm-base"><instance_geometry url="#base-mesh"/>',
    '<node id="arm-upper" name="arm-upper" sid="arm-upper"><translate>0 0 10</translate><rotate sid="shoulder-angle">0 0 1 0</rotate><instance_geometry url="#upper-mesh"/></node>',
    '</node></visual_scene></library_visual_scenes>',
    '<scene><instance_visual_scene url="#scene"/><instance_kinematics_scene url="#arm-kinematics-scene"><bind_kinematics_model node="arm-base"><SIDREF>arm-kinematics-scene/arm-kinematics-instance</SIDREF></bind_kinematics_model></instance_kinematics_scene></scene>',
    '</COLLADA>',
    '',
  ].join('\n'));
}

const KINEMATICS_LIBRARIES = /<library_(joints|kinematics_models|kinematics_scenes|articulated_systems)[\s>][\s\S]*?<\/library_\1>/g;
export function kinematicsNames(dae: string): Set<string> {
  const names = new Set<string>();
  for (const library of dae.match(KINEMATICS_LIBRARIES) ?? []) for (const m of library.matchAll(/\b(?:id|name)="([^"]+)"/g)) names.add(m[1]!);
  return names;
}
export function mentionsKinematics(entry: unknown, names: Set<string>): boolean {
  const text = typeof entry === 'string' ? entry : JSON.stringify(entry) ?? '';
  return /kinemat/i.test(text) || text.split(/[^A-Za-z0-9_-]+/).some((segment) => names.has(segment));
}

export const CUBE_3MF_MM: Box = { min: [0, 0, 0], max: [20, 20, 20] };
export const BASE_MATERIALS = [{ name: 'Grey', color: '#808080' }, { name: 'Red', color: '#FF0000' }];
export function threeMfCube(title = 'fixture'): Buffer {
  const corners = boxCorners(CUBE_3MF_MM);
  const triangles = QUADS.flatMap(([a, b, c, d], face) => {
    const paint = face === 5 ? ' pid="1" p1="1"' : '';
    return [`<triangle v1="${a}" v2="${b}" v3="${c}"${paint}/>`, `<triangle v1="${a}" v2="${c}" v3="${d}"${paint}/>`];
  });
  const model = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<model unit="millimeter" xml:lang="en-US" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02">',
    `<metadata name="Title">${title}</metadata>`,
    '<resources>',
    `<basematerials id="1">${BASE_MATERIALS.map((m) => `<base name="${m.name}" displaycolor="${m.color}"/>`).join('')}</basematerials>`,
    '<object id="2" type="model" pid="1" pindex="0"><mesh>',
    `<vertices>${corners.map(([x, y, z]) => `<vertex x="${x}" y="${y}" z="${z}"/>`).join('')}</vertices>`,
    `<triangles>${triangles.join('')}</triangles>`,
    '</mesh></object>',
    '</resources>',
    '<build><item objectid="2"/></build>',
    '</model>',
    '',
  ].join('\n');
  return zip([
    { name: '[Content_Types].xml', bytes: '<?xml version="1.0" encoding="UTF-8"?>\n<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/></Types>\n' },
    { name: '_rels/.rels', bytes: '<?xml version="1.0" encoding="UTF-8"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Target="/3D/3dmodel.model" Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/></Relationships>\n' },
    { name: '3D/3dmodel.model', bytes: model },
  ]);
}

const ldrawQuads = (box: Box) => {
  const corners = boxCorners(box);
  return QUADS.map((q) => `4 16 ${numbers(q.flatMap((i) => corners[i]!))}`);
};
export const LDRAW_BOX: Box = { min: [0, -20, -10], max: [50, 0, 10] };
export function ldrawBox(author = 'fixture'): Buffer {
  return Buffer.from(['0 Fixture box', '0 Name: box.ldr', `0 Author: ${author}`, '0 BFC NOCERTIFY', ...ldrawQuads(LDRAW_BOX), ''].join('\r\n'));
}
export const PRESENT_PART = '90001.dat';
export const MISSING_PART = '90002.dat';
export function ldrawModelWithParts(parts: string[]): Buffer {
  return Buffer.from(['0 Fixture model', '0 Name: parts.ldr', '0 Author: fixture', ...parts.map((p, i) => `1 16 ${i * 40} 0 0 1 0 0 0 1 0 0 0 1 ${p}`), ''].join('\r\n'));
}
export function ldrawLibrary(): Buffer {
  const part = ['0 Fixture block', `0 Name: ${PRESENT_PART}`, '0 Author: fixture', '0 !LDRAW_ORG Unofficial_Part', '0 BFC NOCERTIFY', '1 16 0 0 0 1 0 0 0 1 0 0 0 1 fixture-box.dat', ''].join('\r\n');
  const primitive = ['0 Fixture box primitive', '0 Name: fixture-box.dat', '0 Author: fixture', '0 !LDRAW_ORG Unofficial_Primitive', '0 BFC NOCERTIFY', ...ldrawQuads({ min: [0, -8, 0], max: [20, 0, 20] }), ''].join('\r\n');
  return zip([{ name: `parts/${PRESENT_PART}`, bytes: part }, { name: 'p/fixture-box.dat', bytes: primitive }]);
}

function iff(id: string, body: Buffer): Buffer {
  const head = Buffer.alloc(8);
  head.write(id, 0, 'latin1');
  head.writeUInt32BE(body.length, 4);
  return Buffer.concat([head, body, body.length % 2 ? Buffer.alloc(1) : Buffer.alloc(0)]);
}
export function lwoBox(form: 'LWO2' | 'LWO3', box: Box): Buffer {
  const layer = Buffer.alloc(4 + 12 + 4);
  layer.write('box', 16, 'latin1');
  const points = Buffer.alloc(8 * 12);
  boxCorners(box).flat().forEach((v, i) => points.writeFloatBE(v, i * 4));
  const polygons = Buffer.concat([Buffer.from('FACE', 'latin1'), ...QUADS.map((q) => {
    const b = Buffer.alloc(2 + q.length * 2);
    b.writeUInt16BE(q.length, 0);
    [...q].reverse().forEach((v, i) => b.writeUInt16BE(v, 2 + i * 2));
    return b;
  })]);
  const body = Buffer.concat([Buffer.from(form, 'latin1'), iff('LAYR', layer), iff('PNTS', points), iff('POLS', polygons)]);
  return iff('FORM', body);
}

export function mdd(times: number[], frames: Vec3[][]): Buffer {
  const points = frames[0]!.length;
  const b = Buffer.alloc(8 + times.length * 4 + frames.length * points * 12);
  b.writeInt32BE(frames.length, 0);
  b.writeInt32BE(points, 4);
  times.forEach((t, i) => b.writeFloatBE(t, 8 + i * 4));
  let at = 8 + times.length * 4;
  for (const frame of frames) for (const p of frame) for (const v of p) { b.writeFloatBE(v, at); at += 4; }
  return b;
}

export function vtkPolydataBox(box: Box): Buffer {
  return Buffer.from([
    '# vtk DataFile Version 3.0',
    'fixture box',
    'ASCII',
    'DATASET POLYDATA',
    'POINTS 8 float',
    ...boxCorners(box).map((c) => numbers(c)),
    'POLYGONS 6 30',
    ...QUADS.map((q) => `4 ${numbers(q)}`),
    '',
  ].join('\n'));
}

export function writeGlb(json: Json, bin: Buffer): Buffer {
  const text = Buffer.from(JSON.stringify(json));
  const jsonChunk = Buffer.concat([text, Buffer.alloc((4 - (text.length % 4)) % 4, 0x20)]);
  const binChunk = Buffer.concat([bin, Buffer.alloc((4 - (bin.length % 4)) % 4)]);
  const head = Buffer.alloc(12);
  head.writeUInt32LE(0x46546c67, 0);
  head.writeUInt32LE(2, 4);
  head.writeUInt32LE(12 + 8 + jsonChunk.length + (binChunk.length ? 8 + binChunk.length : 0), 8);
  const chunk = (type: number, body: Buffer) => { const h = Buffer.alloc(8); h.writeUInt32LE(body.length, 0); h.writeUInt32LE(type, 4); return Buffer.concat([h, body]); };
  return Buffer.concat([head, chunk(0x4e4f534a, jsonChunk), ...(binChunk.length ? [chunk(0x004e4942, binChunk)] : [])]);
}

export function quadGlb(points: Vec3[]): Buffer {
  const positions = Buffer.alloc(points.length * 12);
  points.flat().forEach((v, i) => positions.writeFloatLE(v, i * 4));
  const indices = Buffer.alloc(6 * 2);
  [0, 1, 2, 0, 2, 3].forEach((v, i) => indices.writeUInt16LE(v, i * 2));
  const min = [0, 1, 2].map((k) => Math.min(...points.map((p) => p[k]!)));
  const max = [0, 1, 2].map((k) => Math.max(...points.map((p) => p[k]!)));
  return writeGlb({
    asset: { version: '2.0' },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ name: 'cloth', mesh: 0 }],
    meshes: [{ name: 'cloth', primitives: [{ attributes: { POSITION: 0 }, indices: 1, mode: 4 }] }],
    accessors: [
      { bufferView: 0, componentType: 5126, count: points.length, type: 'VEC3', min, max },
      { bufferView: 1, componentType: 5123, count: 6, type: 'SCALAR' },
    ],
    bufferViews: [{ buffer: 0, byteOffset: 0, byteLength: positions.length, target: 34962 }, { buffer: 0, byteOffset: positions.length, byteLength: indices.length, target: 34963 }],
    buffers: [{ byteLength: positions.length + indices.length }],
  }, Buffer.concat([positions, indices]));
}

export const srgbToLinear = (c: number): number => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
export const linearToSrgb = (c: number): number => (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055);
