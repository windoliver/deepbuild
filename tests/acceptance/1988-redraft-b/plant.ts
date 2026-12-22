import { GlbBuilder, about, conjugate, quatMul, type Json, type Quat, type Vec3 } from './glb.ts';

const b64 = (v: unknown): Buffer => Buffer.from(typeof v === 'string' ? v : '', 'base64');
const answer = (mesh: Buffer, contents: Json[]): Json => ({ outputs: { mesh: mesh.toString('base64'), receipt: Buffer.from(JSON.stringify({ contents })).toString('base64') } });
const isZero = (v: number[], rest: number) => v.every((x) => x === rest);

interface BvhJoint { name: string; offset: Vec3; channels: string[]; children: BvhJoint[] }
function readBvh(text: string): { roots: BvhJoint[]; joints: BvhJoint[]; frames: number; frameTime: number; rows: number[][] } {
  const tokens = text.split(/\s+/).filter(Boolean);
  let i = 0;
  const take = (): string => { if (i >= tokens.length) throw Error('the BVH file ends early'); return tokens[i++]!; };
  const num = (): number => { const v = Number(take()); if (!Number.isFinite(v)) throw Error(`the BVH file holds ${tokens[i - 1]} where a number goes`); return v; };
  const joints: BvhJoint[] = [];
  const joint = (): BvhJoint => {
    const j: BvhJoint = { name: take(), offset: [0, 0, 0], channels: [], children: [] };
    joints.push(j);
    if (take() !== '{') throw Error(`the joint ${j.name} opens with no brace`);
    for (let w = take(); w !== '}'; w = take()) {
      const word = w.toUpperCase();
      if (word === 'OFFSET') j.offset = [num(), num(), num()];
      else if (word === 'CHANNELS') { const n = num(); for (let k = 0; k < n; k++) j.channels.push(take().toUpperCase()); }
      else if (word === 'JOINT') j.children.push(joint());
      else if (word === 'END') { take(); if (take() !== '{') throw Error('an End Site opens with no brace'); while (take() !== '}'); }
      else throw Error(`the joint ${j.name} holds ${w}`);
    }
    return j;
  };
  if (take().toUpperCase() !== 'HIERARCHY') throw Error('the BVH file doesn\'t start with HIERARCHY');
  const roots: BvhJoint[] = [];
  while (tokens[i]?.toUpperCase() === 'ROOT') { i++; roots.push(joint()); }
  if (take().toUpperCase() !== 'MOTION' || take().toUpperCase() !== 'FRAMES:') throw Error('the BVH file has no Frames line');
  const frames = num();
  if (take().toUpperCase() !== 'FRAME' || take().toUpperCase() !== 'TIME:') throw Error('the BVH file has no Frame Time line');
  const frameTime = num();
  const width = joints.reduce((n, j) => n + j.channels.length, 0);
  const rows = Array.from({ length: frames }, () => Array.from({ length: width }, num));
  return { roots, joints, frames, frameTime, rows };
}

export function bvhRotationsInXyzOrder(body: Json): Json {
  const params = (body.params ?? {}) as Json;
  const bvh = readBvh(b64(body.inputs?.file).toString('utf8'));
  const scale = typeof params.unit_scale === 'number' ? params.unit_scale : 1;
  const zUp = params.up === 'z';
  const place = ([x, y, z]: Vec3): Vec3 => (zUp ? [x * scale, z * scale, -y * scale] : [x * scale, y * scale, z * scale]);
  const upTurn = about('X', -90);
  const turn = (q: Quat): Quat => (zUp ? quatMul(quatMul(upTurn, q), conjugate(upTurn)) : q);
  const g = new GlbBuilder();
  const index = new Map(bvh.joints.map((j, k) => [j, k]));
  for (const j of bvh.joints) g.add('nodes', { name: j.name, translation: place(j.offset), ...(j.children.length && { children: j.children.map((c) => index.get(c)!) }) });
  g.json.scenes[0].nodes = bvh.roots.map((r) => index.get(r)!);
  const times = g.floats(bvh.rows.map((_, f) => [f * bvh.frameTime]), 'SCALAR', true);
  const samplers: Json[] = [];
  const channels: Json[] = [];
  let column = 0;
  for (const j of bvh.joints) {
    const own = bvh.rows.map((r) => r.slice(column, column + j.channels.length));
    column += j.channels.length;
    const value = (row: number[], name: string, fallback: number) => { const k = j.channels.indexOf(name); return k < 0 ? fallback : row[k]!; };
    if (j.channels.some((c) => c.endsWith('ROTATION'))) {
      const turns = own.map((row) => turn(quatMul(quatMul(about('X', value(row, 'XROTATION', 0)), about('Y', value(row, 'YROTATION', 0))), about('Z', value(row, 'ZROTATION', 0)))));
      samplers.push({ input: times, output: g.floats(turns, 'VEC4'), interpolation: 'LINEAR' });
      channels.push({ sampler: samplers.length - 1, target: { node: index.get(j)!, path: 'rotation' } });
    }
    if (j.channels.some((c) => c.endsWith('POSITION'))) {
      const places = own.map((row) => place([value(row, 'XPOSITION', j.offset[0]), value(row, 'YPOSITION', j.offset[1]), value(row, 'ZPOSITION', j.offset[2])]));
      samplers.push({ input: times, output: g.floats(places, 'VEC3'), interpolation: 'LINEAR' });
      channels.push({ sampler: samplers.length - 1, target: { node: index.get(j)!, path: 'translation' } });
    }
  }
  g.add('animations', { name: 'motion', samplers, channels });
  return answer(g.write(), [{ path: 'motion', kind: 'clip', state: 'kept', why: `the BVH MOTION section, ${bvh.frames} frames` }]);
}

interface FbxNode { name: string; props: (string | number)[]; children: FbxNode[] }
type Token = { t: 'key' | 'str' | 'num' | 'word' | '{' | '}' | ','; v: string };
function tokenize(text: string): Token[] {
  const out: Token[] = [];
  let i = 0;
  while (i < text.length) {
    const c = text[i]!;
    if (c === ';') { while (i < text.length && text[i] !== '\n') i++; continue; }
    if (/\s/.test(c)) { i++; continue; }
    if (c === '{' || c === '}' || c === ',') { out.push({ t: c, v: c }); i++; continue; }
    if (c === '"') { const end = text.indexOf('"', i + 1); if (end < 0) throw Error('the FBX file ends inside a string'); out.push({ t: 'str', v: text.slice(i + 1, end) }); i = end + 1; continue; }
    const number = /^[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?/.exec(text.slice(i, i + 64));
    if (number) { out.push({ t: 'num', v: number[0] }); i += number[0].length; continue; }
    const word = /^[A-Za-z_*][A-Za-z0-9_|*]*/.exec(text.slice(i, i + 256));
    if (!word) throw Error(`the FBX file holds ${JSON.stringify(text.slice(i, i + 20))}, which this convert can't read`);
    i += word[0].length;
    if (text[i] === ':') { out.push({ t: 'key', v: word[0] }); i++; } else out.push({ t: 'word', v: word[0] });
  }
  return out;
}
function parseFbx(text: string): FbxNode[] {
  const tokens = tokenize(text);
  let i = 0;
  const value = (k: Token): string | number => (k.t === 'num' ? Number(k.v) : k.v);
  const nodes = (closing: boolean): FbxNode[] => {
    const list: FbxNode[] = [];
    while (i < tokens.length && tokens[i]!.t !== '}') {
      const key = tokens[i++]!;
      if (key.t !== 'key') throw Error(`the FBX file holds ${key.v} where a node name goes`);
      const node: FbxNode = { name: key.v, props: [], children: [] };
      if (i < tokens.length && ['str', 'num', 'word'].includes(tokens[i]!.t)) {
        node.props.push(value(tokens[i++]!));
        while (tokens[i]?.t === ',') { i++; node.props.push(value(tokens[i++]!)); }
      }
      if (tokens[i]?.t === '{') { i++; node.children = nodes(true); }
      list.push(node);
    }
    if (closing) { if (tokens[i]?.t !== '}') throw Error('the FBX file ends inside a node'); i++; }
    return list;
  };
  return nodes(false);
}
const kid = (n: FbxNode | undefined, name: string) => n?.children.find((c) => c.name === name);
const numbers = (n: FbxNode | undefined, name: string): number[] => (kid(kid(n, name), 'a')?.props ?? []).map(Number);
const p70 = (n: FbxNode | undefined, name: string): (string | number)[] | undefined => kid(n, 'Properties70')?.children.find((p) => p.name === 'P' && p.props[0] === name)?.props.slice(4);
const vec = (n: FbxNode | undefined, name: string, rest: number): Vec3 => { const v = p70(n, name); return v && v.length >= 3 ? [Number(v[0]), Number(v[1]), Number(v[2])] : [rest, rest, rest]; };
const eulerXyz = ([x, y, z]: number[]): Quat => quatMul(quatMul(about('Z', z!), about('Y', y!)), about('X', x!));
const SECOND = 46186158000;

function curveAt(curve: FbxNode, t: number): number {
  const times = numbers(curve, 'KeyTime').map((k) => k / SECOND);
  const values = numbers(curve, 'KeyValueFloat');
  if (!times.length) return Number(kid(curve, 'Default')?.props[0] ?? 0);
  if (t <= times[0]!) return values[0]!;
  let k = 0;
  while (k + 1 < times.length && times[k + 1]! <= t) k++;
  if (k + 1 >= times.length) return values[k]!;
  return values[k]! + ((values[k + 1]! - values[k]!) * (t - times[k]!)) / (times[k + 1]! - times[k]!);
}

const BAKE_FPS = 24;
export function fbxBakedAt24(body: Json): Json {
  const params = (body.params ?? {}) as Json;
  const source = b64(body.inputs?.file);
  if (source.subarray(0, 18).toString('latin1') === 'Kaydara FBX Binary') throw Error('this convert reads ASCII FBX only, and the file is binary');
  const top = parseFbx(source.toString('utf8'));
  const settings = top.find((n) => n.name === 'GlobalSettings');
  const unit = Number(p70(settings, 'UnitScaleFactor')?.[0] ?? 1);
  const up = Number(p70(settings, 'UpAxis')?.[0] ?? 1);
  if (up !== 1 && up !== 2) throw Error(`the FBX file's UpAxis is ${up}, and this convert turns only a Y or Z up file to +Y`);
  const objects = new Map((top.find((n) => n.name === 'Objects')?.children ?? []).map((n) => [Number(n.props[0]), n]));
  const links = (top.find((n) => n.name === 'Connections')?.children ?? []).filter((c) => c.name === 'C').map((c) => ({ type: String(c.props[0]), src: Number(c.props[1]), dst: Number(c.props[2]), prop: c.props[3] === undefined ? undefined : String(c.props[3]) }));
  const nameOf = (n: FbxNode) => String(n.props[1] ?? '').split('::').at(-1)!;
  const sub = (n: FbxNode) => String(n.props[2] ?? '');
  const into = (dst: number, kind: string, type?: string) => links.filter((l) => l.dst === dst && (!type || l.type === type)).map((l) => ({ ...l, node: objects.get(l.src) })).filter((l) => l.node?.name === kind);
  const outOf = (src: number) => links.filter((l) => l.src === src);
  const sides = Array.isArray(params.side) ? params.side.map(String) : [];
  const sideBytes = Array.isArray(body.inputs?.side) ? (body.inputs.side as string[]).map(b64) : [];
  const g = new GlbBuilder();
  const contents: Json[] = [];
  const nodeOf = new Map<number, number>();
  const models = [...objects].filter(([, n]) => n.name === 'Model');
  for (const [id, m] of models) {
    const t = vec(m, 'Lcl Translation', 0);
    const r = vec(m, 'Lcl Rotation', 0);
    const s = vec(m, 'Lcl Scaling', 1);
    nodeOf.set(id, g.add('nodes', { name: nameOf(m), ...(!isZero(t, 0) && { translation: t }), ...(!isZero(r, 0) && { rotation: eulerXyz(r) }), ...(!isZero(s, 1) && { scale: s }) }));
  }
  const wrap = unit !== 100 || up !== 1 ? g.add('nodes', { name: 'FbxRoot', ...(unit !== 100 && { scale: [unit / 100, unit / 100, unit / 100] }), ...(up === 2 && { rotation: about('X', -90) }) }) : undefined;
  const roots: number[] = [];
  for (const [id] of models) {
    const parent = outOf(id).find((l) => l.type === 'OO' && objects.get(l.dst)?.name === 'Model');
    if (parent) (g.json.nodes[nodeOf.get(parent.dst)!].children ??= []).push(nodeOf.get(id)!);
    else roots.push(nodeOf.get(id)!);
  }
  if (wrap !== undefined) { g.json.nodes[wrap].children = roots; g.json.scenes[0].nodes = [wrap]; } else g.json.scenes[0].nodes = roots;
  const materialOf = new Map<number, number>();
  const material = (id: number, m: FbxNode): number => {
    if (materialOf.has(id)) return materialOf.get(id)!;
    const colour = p70(m, 'DiffuseColor')?.map(Number) ?? [1, 1, 1];
    const pbr: Json = { baseColorFactor: [colour[0], colour[1], colour[2], 1], metallicFactor: 0 };
    const texture = into(id, 'Texture', 'OP').find((l) => l.prop === 'DiffuseColor');
    if (texture) {
      const video = into(texture.src, 'Video')[0]?.node;
      const path = String(kid(video, 'RelativeFilename')?.props[0] ?? kid(video, 'Filename')?.props[0] ?? kid(texture.node, 'FileName')?.props[0] ?? '');
      const name = path.split(/[\\/]/).at(-1)!;
      const at = sides.findIndex((s) => s === path || s.split(/[\\/]/).at(-1) === name);
      if (at >= 0 && sideBytes[at]) {
        const image = g.add('images', { name, bufferView: g.view(sideBytes[at]!), mimeType: /\.jpe?g$/i.test(name) ? 'image/jpeg' : 'image/png' });
        pbr.baseColorTexture = { index: g.add('textures', { source: image }) };
        contents.push({ path: name, kind: 'image', state: 'kept', why: 'the diffuse map, from its side file' });
      } else contents.push({ path: name, kind: 'image', state: 'dropped', why: 'no side file holds it' });
    }
    materialOf.set(id, g.add('materials', { name: nameOf(m), pbrMetallicRoughness: pbr }));
    contents.push({ path: nameOf(m), kind: 'material', state: 'kept', why: 'an FBX material' });
    return materialOf.get(id)!;
  };
  const weightsOf = new Map<number, { node: number; defaults: number[] }>();
  for (const [modelId, m] of models) {
    for (const geo of into(modelId, 'Geometry', 'OO').filter((l) => sub(l.node!) === 'Mesh')) {
      const node = geo.node!;
      const positions = numbers(node, 'Vertices');
      const points = Array.from({ length: positions.length / 3 }, (_, k) => positions.slice(k * 3, k * 3 + 3));
      const triangles: number[] = [];
      let polygon: number[] = [];
      for (const raw of numbers(node, 'PolygonVertexIndex')) {
        polygon.push(raw < 0 ? -raw - 1 : raw);
        if (raw < 0) { for (let k = 1; k + 1 < polygon.length; k++) triangles.push(polygon[0]!, polygon[k]!, polygon[k + 1]!); polygon = []; }
      }
      const attributes: Json = { POSITION: g.floats(points, 'VEC3', true) };
      const uv = kid(node, 'LayerElementUV');
      if (uv) {
        const mapping = String(kid(uv, 'MappingInformationType')?.props[0]);
        const reference = String(kid(uv, 'ReferenceInformationType')?.props[0]);
        if (mapping !== 'ByControlPoint') throw Error(`the mesh ${nameOf(m)}'s UVs are mapped ${mapping}, and this convert reads UVs by control point only`);
        const coords = numbers(uv, 'UV');
        const at = reference === 'IndexToDirect' ? numbers(uv, 'UVIndex') : points.map((_, k) => k);
        attributes.TEXCOORD_0 = g.floats(points.map((_, k) => [coords[at[k]! * 2]!, 1 - coords[at[k]! * 2 + 1]!]), 'VEC2');
      }
      const primitive: Json = { attributes, indices: g.indices(triangles) };
      const mat = into(modelId, 'Material', 'OO')[0];
      if (mat) primitive.material = material(mat.src, mat.node!);
      const mesh: Json = { name: nameOf(node), primitives: [primitive] };
      const meshNode = nodeOf.get(modelId)!;
      g.json.nodes[meshNode].mesh = g.add('meshes', mesh);
      contents.push({ path: nameOf(m), kind: 'object', state: 'kept', why: 'an FBX mesh model' });
      const skin = into(geo.src, 'Deformer', 'OO').find((l) => sub(l.node!) === 'Skin');
      if (skin) {
        const clusters = into(skin.src, 'Deformer', 'OO').filter((l) => sub(l.node!) === 'Cluster');
        const influences: [number, number][][] = points.map(() => []);
        const joints: number[] = [];
        const inverse: number[][] = [];
        clusters.forEach((c, k) => {
          const link = into(c.src, 'Model', 'OO')[0];
          if (!link) throw Error(`the cluster ${nameOf(c.node!)} links no joint`);
          joints.push(nodeOf.get(link.src)!);
          inverse.push(numbers(c.node, 'Transform'));
          const weights = numbers(c.node, 'Weights');
          numbers(c.node, 'Indexes').forEach((v, w) => influences[v]!.push([k, weights[w]!]));
        });
        const top4 = influences.map((list) => [...list].sort((a, b) => b[1] - a[1]).slice(0, 4));
        attributes.JOINTS_0 = g.bytes4(top4.map((list) => [0, 1, 2, 3].map((k) => list[k]?.[0] ?? 0)));
        attributes.WEIGHTS_0 = g.floats(top4.map((list) => { const sum = list.reduce((n, x) => n + x[1], 0) || 1; return [0, 1, 2, 3].map((k) => (list[k]?.[1] ?? 0) / sum); }), 'VEC4');
        g.json.nodes[meshNode].skin = g.add('skins', { joints, inverseBindMatrices: g.floats(inverse, 'MAT4') });
      }
      const blend = into(geo.src, 'Deformer', 'OO').find((l) => sub(l.node!) === 'BlendShape');
      if (blend) {
        const channels = into(blend.src, 'Deformer', 'OO').filter((l) => sub(l.node!) === 'BlendShapeChannel');
        primitive.targets = [];
        const defaults: number[] = [];
        mesh.extras = { targetNames: [] };
        channels.forEach((c) => {
          const shape = into(c.src, 'Geometry', 'OO')[0]?.node;
          const deltas = points.map(() => [0, 0, 0]);
          const moved = numbers(shape, 'Vertices');
          numbers(shape, 'Indexes').forEach((v, k) => { deltas[v] = moved.slice(k * 3, k * 3 + 3); });
          primitive.targets.push({ POSITION: g.floats(deltas, 'VEC3', true) });
          mesh.extras.targetNames.push(nameOf(c.node!));
          defaults.push(Number(p70(c.node, 'DeformPercent')?.[0] ?? kid(c.node, 'DeformPercent')?.props[0] ?? 0) / 100);
          weightsOf.set(c.src, { node: meshNode, defaults });
        });
        mesh.weights = defaults;
      }
    }
  }
  for (const [stackId, stack] of [...objects].filter(([, n]) => n.name === 'AnimationStack')) {
    const start = Number(p70(stack, 'LocalStart')?.[0] ?? 0);
    const stop = Number(p70(stack, 'LocalStop')?.[0] ?? 0);
    const count = Math.round(((stop - start) / SECOND) * BAKE_FPS);
    const times = Array.from({ length: count + 1 }, (_, k) => k / BAKE_FPS);
    const curveNodes = into(stackId, 'AnimationLayer', 'OO').flatMap((layer) => into(layer.src, 'AnimationCurveNode', 'OO'));
    const samplers: Json[] = [];
    const channels: Json[] = [];
    const input = times.length > 1 ? g.floats(times.map((t) => [t]), 'SCALAR', true) : undefined;
    const weightCurves = new Map<number, Map<number, FbxNode | number>>();
    for (const cn of curveNodes) {
      const target = outOf(cn.src).find((l) => l.type === 'OP' && objects.has(l.dst));
      if (!target || input === undefined) continue;
      const component = (axis: string): FbxNode | number => into(cn.src, 'AnimationCurve', 'OP').find((l) => l.prop === `d|${axis}`)?.node ?? Number(p70(cn.node, `d|${axis}`)?.[0] ?? 0);
      const at = (c: FbxNode | number, t: number) => (typeof c === 'number' ? c : curveAt(c, t));
      if (target.prop === 'DeformPercent') {
        const held = weightsOf.get(target.dst);
        if (!held) continue;
        const channelsOfMesh = weightCurves.get(held.node) ?? new Map<number, FbxNode | number>();
        channelsOfMesh.set(target.dst, component('DeformPercent'));
        weightCurves.set(held.node, channelsOfMesh);
        continue;
      }
      const path = ({ 'Lcl Translation': 'translation', 'Lcl Rotation': 'rotation', 'Lcl Scaling': 'scale' } as Record<string, string>)[target.prop ?? ''];
      const node = nodeOf.get(target.dst);
      if (!path || node === undefined) continue;
      const xyz = ['X', 'Y', 'Z'].map(component);
      const rows = times.map((t) => { const v = xyz.map((c) => at(c, t)); return path === 'rotation' ? eulerXyz(v) : v; });
      samplers.push({ input, output: g.floats(rows, path === 'rotation' ? 'VEC4' : 'VEC3'), interpolation: 'LINEAR' });
      channels.push({ sampler: samplers.length - 1, target: { node, path } });
    }
    for (const [node, curves] of weightCurves) {
      const order = [...weightsOf].filter(([, w]) => w.node === node);
      const rows = times.flatMap((t) => order.map(([channel, w], k) => { const c = curves.get(channel); return c === undefined ? w.defaults[k]! : (typeof c === 'number' ? c : curveAt(c, t)) / 100; }));
      samplers.push({ input, output: g.floats(rows.map((v) => [v]), 'SCALAR'), interpolation: 'LINEAR' });
      channels.push({ sampler: samplers.length - 1, target: { node, path: 'weights' } });
    }
    if (channels.length) {
      g.add('animations', { name: nameOf(stack), samplers, channels });
      contents.push({ path: nameOf(stack), kind: 'clip', state: 'kept', why: `an FBX animation stack, baked at ${BAKE_FPS} frames a second` });
    } else contents.push({ path: nameOf(stack), kind: 'clip', state: 'dropped', why: 'the stack keys no curve, and a glTF animation holds at least one channel' });
  }
  return answer(g.write(), contents);
}
