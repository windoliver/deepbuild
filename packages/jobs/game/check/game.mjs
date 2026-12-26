import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { CODES } from './codes.mjs';
import { evaluate, faces, local, open, point, samplesOf, surface, unturned } from './evaluate.mjs';
import { judgeVehicle, unfit } from './vehicle.mjs';
import { physics, shading } from './wasm.mjs';

const CLASSES = Object.assign({}, ...['tool', 'vehicle'].map((dir) => JSON.parse(readFileSync(new URL(`../${dir}/classes.json`, import.meta.url), 'utf8'))));
const FORWARD = { '+z': [0, 0, 1], '-z': [0, 0, -1], '+x': [1, 0, 0], '-x': [-1, 0, 0] };
const TURNED = { '+z': [0, 0, 0, 1], '-z': [0, 1, 0, 0], '+x': [0, -Math.SQRT1_2, 0, Math.SQRT1_2], '-x': [0, Math.SQRT1_2, 0, Math.SQRT1_2] };
const ARM = /shoulder|clavicle|arm|elbow|wrist|hand|finger|thumb/;
const SAMPLES = 256;
const bytes = (v) => Buffer.from(String(Array.isArray(v) ? v[0] ?? '' : v ?? ''), 'base64');
const given = (v) => (Array.isArray(v) ? v.length > 0 : typeof v === 'string' && v.length > 0);
const round = (x, d = 3) => Number(x.toFixed(d));
const plain = (name) => name.toLowerCase().replace(/[^a-z]/g, '');
const span = (pts, k) => [pts.reduce((m, p) => Math.min(m, p[k]), Infinity), pts.reduce((m, p) => Math.max(m, p[k]), -Infinity)];

function makerOf(chain, input, kind) {
  const hit = chain.find((c) => (c.input === input || c.input.startsWith(`${input}/`)) && (!kind || c.kind === kind));
  return hit ? `${hit.kind} on ${hit.tool} (key ${hit.key})` : null;
}

function errorOf(lod, source, leavesOut) {
  const all = source.flat();
  const diag = Math.hypot(...[0, 1, 2].map((k) => span(all, k)[1] - span(all, k)[0])) || 1;
  const [from, to] = leavesOut ? [source, lod] : [lod, source];
  const near = surface(to);
  return samplesOf(from, SAMPLES).reduce((s, p) => s + near(p), 0) / SAMPLES / diag;
}

function imageSize(asset, image) {
  const view = asset.json.bufferViews[image.bufferView];
  const png = asset.bin.subarray(view.byteOffset ?? 0, (view.byteOffset ?? 0) + view.byteLength);
  return png.length >= 24 && png.toString('latin1', 12, 16) === 'IHDR' ? Math.max(png.readUInt32BE(16), png.readUInt32BE(20)) : 0;
}

function pivotOf(role, [x0, x1], [y0, y1], [z0, z1]) {
  const [cx, cy, cz] = [(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2];
  if (role === 'hinge') {
    const edges = [[x0, z0], [x0, z1], [x1, z0], [x1, z1]].map(([x, z]) => ({ x, z, d: Math.hypot(x, z) })).sort((a, b) => a.d - b.d);
    return { offset: edges[0].d, at: [-edges[0].x, 0, -edges[0].z], where: 'the nearest vertical edge of its bounds, the hinge axis' };
  }
  if (role === 'wall') return { offset: Math.hypot(cx, cy, z0), at: [-cx, -cy, -z0], where: 'the centre of its back (−Z) face' };
  if (role === 'grip') {
    const out = [[x0, x1], [y0, y1], [z0, z1]].map(([lo, hi]) => (0 < lo ? lo : 0 > hi ? hi : 0));
    return { offset: Math.hypot(...out), at: out.map((v) => -v), where: 'inside its bounds' };
  }
  return { offset: Math.hypot(cx, cz), at: [-cx, 0, -cz], where: 'the centre of its bottom face' };
}

const texturesOf = (m) => Object.entries(m ?? {}).flatMap(([k, v]) => (v === null || typeof v !== 'object' ? [] : k.endsWith('Texture') && v.index !== undefined ? [[k, v.index]] : texturesOf(v)));

export function judge(spec) {
  const params = spec.job.params;
  const chain = spec.job.chain ?? [];
  const inputs = spec.job.inputs ?? {};
  const budget = { ...CLASSES[params.budget], ...(params.override ?? {}) };
  const found = [];
  const readings = {};
  const say = (code, text) => found.push(`${code}: ${text}. Fix: ${CODES[code].fix}`);
  const vehicle = params.class === 'vehicle';
  const tool = `${vehicle ? 'asset-vehicle@1.0.0' : 'asset-game@1.2.0'}, this job's own tool`;
  const sourceName = given(inputs.rigged) ? 'rigged' : 'mesh';
  const source = makerOf(chain, sourceName) ?? `the input ${sourceName}, given by hash`;
  const lod0Made = makerOf(chain, 'lod0') ? null : 'the input lod0, given by hash';
  const remeshed = makerOf(chain, 'lod0', 'remesh');
  const unwrapped = lod0Made ?? makerOf(chain, 'lod0', 'unwrap') ?? 'no unwrap job';
  const simplified = makerOf(chain, 'lods', 'simplify') ?? 'the input lods, given by hash';
  const atlas = makerOf(chain, 'lod0', 'atlas');
  const cut = makerOf(chain, 'lod0', 'simplify');
  const partsFrom = cut ? `${cut}, on ${source}` : source;
  const wrong = vehicle && unfit(open(bytes(inputs.mesh), 'the generation mesh'), params);
  if (wrong) {
    say(wrong[0], `${wrong[1]}; it comes from ${source}`);
    return { found, readings };
  }
  const lod0From = lod0Made ?? remeshed ?? `${unwrapped}, on ${partsFrom} with no remesh job before it`;
  const assetBytes = bytes(spec.outputs.asset);
  const asset = open(assetBytes, 'the asset');
  const set = JSON.parse(bytes(spec.outputs.set).toString('utf8'));
  const roots = asset.json.scenes[asset.json.scene ?? 0].nodes;
  const root = asset.json.nodes[roots[0]];
  const name = root.name ?? 'the asset';
  const levels = roots.map((r) => evaluate(asset, r));
  const lod0 = levels[0];
  const points = lod0.flatMap((p) => p.positions);
  const [xs, ys, zs] = [0, 1, 2].map((k) => span(points, k));

  readings.lods = levels.length;
  if (levels.length !== budget.lods) say('budget.lods', `the set ${name} holds ${levels.length} levels of detail, and ${params.budget} sets ${budget.lods}; the levels after LOD 0 come from ${simplified}`);
  levels.forEach((parts, i) => {
    const n = parts.reduce((s, p) => s + p.order.length / 3, 0);
    readings[`lod${i}_triangles`] = n;
    const limit = budget.triangles[i];
    if (limit !== undefined && n > limit) say('budget.triangles', `LOD ${i} of ${name} has ${n} triangles, over ${params.budget}'s budget of ${limit} at LOD ${i}; LOD ${i} comes from ${i ? simplified : lod0From}`);
  });

  levels.forEach((parts, i) => {
    for (const m of new Set(parts.map((p) => p.material).filter((x) => x !== undefined))) {
      for (const [slot, texture] of texturesOf(asset.json.materials?.[m])) {
        if (asset.json.images?.[asset.json.textures?.[texture]?.source]) continue;
        say('texture.missing', `LOD ${i} of ${name} draws with the material ${asset.json.materials[m].name ?? m}, whose ${slot} is texture ${texture}, and the set holds ${asset.json.textures?.length ?? 0} textures; the set comes from ${tool}`);
      }
    }
  });

  const sourceGlb = open(bytes(given(inputs.rigged) ? inputs.rigged : given(inputs.mesh) ? inputs.mesh : inputs.lod0), 'the generation mesh');
  const sourceParts = sourceGlb.json.scenes[sourceGlb.json.scene ?? 0].nodes.flatMap((r) => evaluate(sourceGlb, r));
  const placeSource = vehicle ? local({ rotation: TURNED[params.forward ?? '+z'], translation: [0, -span(sourceParts.flatMap((p) => p.positions), 1)[0], 0] }) : local(root);
  const sourceFaces = faces(sourceParts).map((f) => f.map((v) => point(placeSource, v)));
  const errors = levels.map((level) => errorOf(faces(level), sourceFaces, vehicle));
  errors.forEach((e, i) => { readings[`lod${i}_error`] = e; });
  for (let i = 1; i < errors.length; i += 1) if (!(errors[i] > errors[i - 1])) say('lod.error', `LOD ${i}'s screen-space error ${errors[i].toPrecision(3)} doesn't rise above LOD ${i - 1}'s ${errors[i - 1].toPrecision(3)}; LOD ${i} comes from ${simplified}`);

  const images = (asset.json.images ?? []).map((im) => imageSize(asset, im));
  readings.texture_px = images.length ? Math.max(...images) : 0;
  images.forEach((px, i) => { if (px > budget.texture) say('budget.texture', `the texture ${i} of ${name} is ${px} px, over ${params.budget}'s ${budget.texture} px`); });

  const materials = new Set(lod0.map((p) => p.material ?? -1)).size;
  readings.materials = materials;
  if (materials > budget.materials_max) say('materials_max', `LOD 0 of ${name} carries ${materials} materials, over ${params.budget}'s materials_max ${budget.materials_max}; fix: ${vehicle ? 'draw its parts with fewer' : 'bake them into one atlas (the recipe\'s bake: "atlas" runs the atlas job on uv1)'}. they come from ${atlas ?? source}`);

  const height = ys[1] - ys[0];
  readings.ground_m = ys[0];
  readings.height_m = height;
  const role = params.pivot ?? 'floor';
  if ((params.class === 'character' || !['wall', 'grip'].includes(role)) && Math.abs(ys[0]) > 0.01) say('ground', `the evaluated bind pose of ${name} has its lowest vertex at y = ${round(ys[0])} m, off y = 0 by more than 1 cm; its root node comes from ${tool}`);
  if (Math.abs(height - params.height) > 0.02 * params.height) say('height', `the evaluated bind pose of ${name} is ${round(height)} m tall, off the recipe's ${params.height} m by more than 2%; it comes from ${source}`);

  const lod0Input = open(bytes(inputs.lod0), 'lod0');
  const made = lod0Input.json.scenes[lod0Input.json.scene ?? 0].nodes.flatMap((r) => evaluate(lod0Input, r)).map((p) => p.hash);
  const kept = lod0.map((p) => p.hash);
  const turned = point(local({ rotation: root.rotation ?? [0, 0, 0, 1] }), FORWARD[params.forward ?? '+z']);
  const facesZ = Math.hypot(turned[0], turned[1], turned[2] - 1) < 0.001;
  const same = made.join() === kept.join();
  const meshHash = (hs) => createHash('sha256').update(hs.join()).digest('hex');
  const lod0Sha = createHash('sha256').update(bytes(inputs.lod0)).digest('hex');
  if (vehicle) {
    if (!(errors[0] <= 0.01)) say('facing', `LOD 0 of ${name} lies ${round(errors[0], 4)} of its diagonal from the given mesh turned from ${params.forward ?? '+z'} to +Z, over 0.01 (${tool})`);
  } else if (!facesZ || !same) say('facing', `the asset ${name}${facesZ ? '' : ` doesn't face +Z: its root node turns ${params.forward ?? '+z'} to [${turned.map((v) => round(v))}]`}${same ? '' : `${facesZ ? '' : ', and'} its LOD 0 vertices (hash ${meshHash(kept)}) aren't those of the lod0 input ${lod0Sha} (hash ${meshHash(made)}): they were turned`}; turn it under a new root node, never by rotating vertices (${tool})`);

  const meshNodes = [...new Set(lod0.map((p) => p.node))];
  const sha = createHash('sha256').update(assetBytes).digest('hex');
  const atRest = unturned(asset, roots[0]);
  const restSha = createHash('sha256').update(atRest).digest('hex');
  const report = shading({ items: Object.fromEntries(meshNodes.map((n) => [`n${n}`, { kind: 'mesh.asset@1', params: { sha256: restSha, node: n } }])) }, { assets: { [restSha]: atRest.toString('base64') }, resolution: budget.texture, texel: budget.texel, uv_fill_min: budget.uv_fill_min });
  const results = report.results ?? [];
  if (!results.length) say('uv_fill_min', `geometry.shading read nothing of LOD 0 (${JSON.stringify(report.blocked ?? report.error ?? null).slice(0, 300)})`);
  const triangles = results.reduce((s, r) => s + (r.triangles ?? 0), 0);
  const hidden = results.reduce((s, r) => s + (r.hidden_faces ?? 0), 0);
  readings.hidden_share = triangles ? hidden / triangles : 0;
  readings.islands = results.reduce((s, r) => s + (r.islands ?? 0), 0);
  const uv1 = results.map((r) => r.uv?.uv1).filter(Boolean);
  if (results.length && uv1.length < results.length) say('uv_fill_min', `LOD 0 of ${name} has no uv1; uv1 is the unwrap job's: ${unwrapped}`);
  if (uv1.length) {
    readings.uv1_fill = uv1.reduce((s, u) => s + u.uv_fill, 0);
    const p5 = uv1.map((u) => u.texel_p5).filter((x) => typeof x === 'number');
    const p95 = uv1.map((u) => u.texel_p95).filter((x) => typeof x === 'number');
    if (p5.length) readings.texel_p5 = Math.min(...p5);
    if (p95.length) readings.texel_p95 = Math.max(...p95);
    if (readings.uv1_fill < budget.uv_fill_min) say('uv_fill_min', `uv1 of ${name} fills ${round(readings.uv1_fill)} of its square, under ${params.budget}'s uv_fill_min ${budget.uv_fill_min}; uv1 is the unwrap job's: ${unwrapped}`);
    if (readings.texel_p5 !== undefined && (readings.texel_p5 < budget.texel[0] || readings.texel_p95 > budget.texel[1])) say('texel', `uv1 of ${name} runs ${round(readings.texel_p5, 1)} to ${round(readings.texel_p95, 1)} px/m at ${budget.texture} px, outside ${params.budget}'s texel [${budget.texel}]; uv1 is the unwrap job's: ${unwrapped}`);
  }
  if (readings.hidden_share > budget.hidden_max) say('hidden_max', `${hidden} of LOD 0's ${triangles} triangles (${round(readings.hidden_share, 4)}) can't be seen from outside ${name}, over ${params.budget}'s hidden_max ${budget.hidden_max}: the hidden faces ${results.flatMap((r) => r.ids?.hidden_faces ?? []).join(', ')}; they come from ${lod0From}`);
  if (readings.islands > budget.islands_max) say('islands_max', `LOD 0 of ${name} is ${readings.islands} separate pieces, over ${params.budget}'s islands_max ${budget.islands_max}, the smallest ${results.flatMap((r) => r.ids?.smallest_island ?? []).join(', ')}; they come from ${lod0From}`);

  if (vehicle) judgeVehicle({ mesh: sourceGlb, asset, assetBytes, sha, levels, name, params, set, source: partsFrom, tool, simplified, say, readings });

  if (params.class === 'prop') {
    if (!set.shape) say('physics.agree', `the prop ${name} declares no static shape; its set comes from ${tool}`);
    else {
      const world = {
        kind: 'physics.world@1', dimensions: 3, step_rate: 120, substeps: 4, gravity: [0, -9.81, 0], seed: 936, mode: 'dynamic',
        capacity: { bodies: 4, shapes: 4, joints: 4, contacts: 64, particles: 0 }, backend: { name: 'rapier3d', version: '=0.36.1' },
        contact_materials: { ground: { friction: 0.8, restitution: 0, density: 1000 } },
        shapes: { prop: { ...set.shape, from: { ...set.shape.from, asset: sha } } },
        bodies: { prop: { kind: 'static', shapes: [{ shape: 'prop', contact_material: 'ground' }] } },
      };
      const agreed = physics({ call: 'agree', scene: { worlds: { set: world }, 'physics.assets': { [sha]: assetBytes.toString('base64') } }, world: 'set', shapes: ['prop'], grid: 64 });
      readings.agree_rays = agreed.result?.rays ?? 0;
      if (agreed.ok !== true || agreed.verdict !== 'PASS') say('physics.agree', `the static shape ${set.shape.kind} built from ${name}'s LOD 0 ${agreed.verdict === 'FAIL' ? `misses the drawn surface: ${JSON.stringify(agreed.failures).slice(0, 400)}` : `wasn't judged: ${JSON.stringify(agreed).slice(0, 400)}`}; the shape comes from ${tool}`);
    }
    const p = pivotOf(role, xs, ys, zs);
    readings.pivot_offset_m = p.offset;
    if (p.offset > 0.002) say('pivot', `${name} declares pivot ${role}, and its origin is ${round(p.offset)} m from ${p.where} (offset [${p.at.map((v) => round(v))}] m); the origin comes from ${source}`);
    if (budget.grid) {
      [['x', xs], ['y', ys], ['z', zs]].forEach(([axis, [lo, hi]]) => {
        const e = hi - lo;
        if (Math.abs(e / budget.grid - Math.round(e / budget.grid)) * budget.grid > 0.001) say('kit_part', `${name}'s extent ${axis} is ${round(e)} m, which isn't a multiple of ${budget.grid} m; it comes from ${source}`);
      });
      if (!['floor', 'wall'].includes(role)) say('kit_part', `${name} declares pivot ${role}, and a kit part attaches by its bottom face (pivot floor) or its back face (pivot wall)`);
    }
  }

  if (params.class === 'character') {
    const owned = lod0.flatMap((p) => p.positions.map((v, i) => ({ v, bone: p.owner?.[i] ?? '' })));
    const joints = Math.max(0, ...lod0.map((p) => p.joints));
    const influences = Math.max(0, ...lod0.map((p) => p.influences));
    readings.bones = joints;
    if (joints > budget.bones) say('budget.bones', `${name}'s skin has ${joints} bones, over ${params.budget}'s ${budget.bones}; it comes from ${source}`);
    if (influences > budget.influences) say('budget.influences', `a vertex of ${name} is weighted to ${influences} bones, over ${params.budget}'s ${budget.influences}; it comes from ${source}`);
    const torso = owned.filter((o) => !ARM.test(plain(o.bone)));
    const tx = span(torso.map((o) => o.v), 0);
    const tz = span(torso.map((o) => o.v), 2);
    const axis = [(tx[0] + tx[1]) / 2, (tz[0] + tz[1]) / 2];
    const reach = (o) => Math.hypot(o.v[0] - axis[0], o.v[2] - axis[1]);
    const fit = torso.reduce((m, o) => Math.max(m, reach(o)), 0);
    const bonesAt = (r, among) => [...new Set(among.filter((o) => Math.abs(reach(o) - r) <= 0.01).map((o) => o.bone))].sort();
    const written = set.capsule?.radius;
    readings.capsule_radius_m = written ?? 0;
    if (typeof written !== 'number' || Math.abs(written - fit) > 0.01) {
      const at = typeof written === 'number' ? bonesAt(written, owned) : [];
      say('capsule.fit', `the capsule's radius ${typeof written === 'number' ? `${round(written)} m` : 'is missing'}${at.length ? `, set by the bones ${at.join(', ')}` : ''}, isn't the torso and legs' fit of ${round(fit)} m, set by the bones ${bonesAt(fit, torso).join(', ')}; the capsule comes from ${tool}`);
    }
    const head = owned.filter((o) => plain(o.bone).includes('head')).map((o) => o.v);
    const style = params.style ?? 'realistic';
    const band = budget.proportion?.[style];
    if (!head.length) say('character.proportion', `no bone of ${name} named head holds vertices, so its height in heads can't be read`);
    else if (band) {
      const [lo, hi] = span(head, 1);
      const heads = height / (hi - lo);
      const read = Math.round(heads * 2) / 2;
      readings.heads = heads;
      if (read < band[0] || read > band[1]) say('character.proportion', `${name} is ${round(heads, 2)} heads tall (read as ${read}), outside ${style}'s band [${band.join(', ')}]; it comes from ${source}`);
    }
  }
  return { found, readings };
}
