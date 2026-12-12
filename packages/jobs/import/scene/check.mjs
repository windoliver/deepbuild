import { createRequire } from 'node:module';
import { convertScene } from './convert.mjs';
import { readAccessor, readGlb } from './gltf.mjs';
import { Refused } from './specs.mjs';

const load = createRequire(import.meta.url);
const KEY_TOLERANCE = 1e-5;
let validator;

async function validatorFault(glb) {
  validator ??= load('./vendor/gltf-validator/gltf_validator.dart.js');
  let report;
  try {
    report = await validator.validateBytes(new Uint8Array(glb), {
      uri: 'mesh.glb', format: 'glb', maxIssues: 0, writeTimestamp: false,
      externalResourceFunction: (uri) => Promise.reject(new Error(`the .glb names the outside file ${uri}`)),
    });
  } catch (e) {
    return `the glTF Validator can't read the mesh: ${e?.message ?? e}`;
  }
  const errors = (report.issues?.messages ?? []).filter((m) => m.severity === 0);
  return errors.length ? `the glTF Validator finds ${errors.length} errors in the mesh, first ${errors[0].code} at ${errors[0].pointer ?? `byte ${errors[0].offset ?? 0}`}: ${errors[0].message}` : undefined;
}

function nodeKeys(json) {
  const seen = new Map();
  return (json.nodes ?? []).map((n) => {
    const base = `${n.extras?.path ?? n.name}${n.extras?.joint ? `#${n.extras.joint}` : ''}${n.extras?.instance !== undefined ? `[${n.extras.instance}]` : ''}`;
    const k = seen.get(base) ?? 0;
    seen.set(base, k + 1);
    return k ? `${base}~${k}` : base;
  });
}

function instancingFault(want, got) {
  const wantKeys = nodeKeys(want.json);
  const gotIndex = new Map(nodeKeys(got.json).map((k, i) => [k, i]));
  const users = new Map();
  wantKeys.forEach((k, i) => {
    const m = want.json.nodes[i].mesh;
    if (m !== undefined) users.set(m, [...(users.get(m) ?? []), k]);
  });
  for (const [m, keys] of users) {
    if (keys.length < 2) continue;
    const held = new Set(keys.map((k) => got.json.nodes?.[gotIndex.get(k)]?.mesh));
    if (held.size !== 1 || held.has(undefined)) {
      return `the ${keys.length} nodes placing instances of ${want.json.meshes[m].extras?.path ?? want.json.meshes[m].name} (${keys.join(', ')}) hold ${held.size} meshes where they share one`;
    }
  }
  for (const k of wantKeys) if (!gotIndex.has(k)) return `the mesh has no node for ${k}`;
  return undefined;
}

function materialOf({ json }, index) {
  if (index === undefined) return 'no material';
  const m = json.materials?.[index];
  return m?.extras?.path ?? `${m?.name} ${JSON.stringify(m?.pbrMetallicRoughness?.baseColorFactor ?? [])}`;
}

function materialFault(want, got) {
  const gotIndex = new Map(nodeKeys(got.json).map((k, i) => [k, i]));
  const wantKeys = nodeKeys(want.json);
  for (const [i, node] of (want.json.nodes ?? []).entries()) {
    if (node.mesh === undefined) continue;
    const other = got.json.nodes?.[gotIndex.get(wantKeys[i])];
    const wanted = want.json.meshes[node.mesh].primitives.map((p) => materialOf(want, p.material));
    const held = other?.mesh === undefined ? [] : got.json.meshes[other.mesh].primitives.map((p) => materialOf(got, p.material));
    if (JSON.stringify(wanted) !== JSON.stringify(held)) return `the prim ${wantKeys[i]} holds ${held.join(', ') || 'no mesh'} where its binding gives ${wanted.join(', ')}`;
  }
  return undefined;
}

function variantFault(expected, report, params) {
  for (const row of expected.variants) {
    const other = report?.variants?.find((r) => r.prim === row.prim && r.set === row.set);
    if (other?.used !== row.used) {
      const by = params?.variants?.[row.set] !== undefined ? 'the param variants' : 'the file';
      return `the variant set ${row.set} at ${row.prim} reads ${other?.used ?? 'nothing'} where ${by} selects ${row.used}`;
    }
  }
  return undefined;
}

function clipKeys(glb, animation) {
  const start = animation.extras?.start ?? 0;
  const keys = new Set();
  for (const s of animation.samplers) for (const t of readAccessor(glb, s.input)) keys.add(t + start);
  return [...keys].sort((a, b) => a - b);
}

function clipFault(expected, got, report) {
  for (const clip of expected.clips) {
    const animation = got.json.animations?.find((a) => a.name === clip.name);
    if (!animation) return `the clip ${clip.name} is missing from the mesh (the file keys it ${clip.keys.length} times, ${clip.start} s to ${clip.end} s)`;
    const keys = clipKeys(got, animation);
    const close = (a, b) => a.length === b.length && a.every((t, i) => Math.abs(t - b[i]) <= KEY_TOLERANCE * Math.max(1, Math.abs(b[i])));
    const said = report?.clips?.find((c) => c.name === clip.name)?.keys ?? [];
    if (!close(keys, clip.keys) || !close(said, clip.keys)) {
      return `the clip ${clip.name} keys at ${keys.slice(0, 4).join(', ')}${keys.length > 4 ? ', …' : ''} s where the file's time codes ÷ ${expected.time_codes_per_second} give ${clip.keys.slice(0, 4).join(', ')}${clip.keys.length > 4 ? ', …' : ''} s`;
    }
  }
  for (const animation of got.json.animations ?? []) if (!expected.clips.some((c) => c.name === animation.name)) return `the clip ${animation.name} is in the mesh, and the file animates nothing by that name`;
  return undefined;
}

function layerFault(expected, report) {
  const read = report?.layers ?? [];
  const extra = read.find((l) => !expected.layers.includes(l));
  return extra ? `the import read the layer ${extra}, which the file's composition doesn't` : undefined;
}

export async function sceneOutputs(file, outputs, params) {
  const mesh = Buffer.from(String(outputs?.mesh ?? ''), 'base64');
  let report;
  try { report = JSON.parse(Buffer.from(String(outputs?.report ?? ''), 'base64').toString('utf8')); } catch (e) { return `the report isn't JSON: ${e.message}`; }
  const invalid = await validatorFault(mesh);
  if (invalid) return invalid;
  let expected;
  try {
    expected = convertScene(file, params);
  } catch (e) {
    if (e instanceof Refused) return `${e.message}, yet the import kept a mesh`;
    return `the check can't read the file: ${e.message}`;
  }
  const want = readGlb(expected.glb);
  let got;
  try { got = readGlb(mesh); } catch (e) { return e.message; }
  return instancingFault(want, got) ?? variantFault(expected.report, report, params) ?? materialFault(want, got) ?? clipFault(expected.report, got, report) ?? layerFault(expected.report, report);
}
