import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { REPO, blocked, brief, openLineProgram, suppliedOrBuiltBinary } from '../3529/common.mjs';

const root = join(REPO, 'packs');
const scene = { MeshInstance3D: 'mesh_instance_3d', OmniLight3D: 'omni_light_3d', SpotLight3D: 'spot_light_3d' };
const packs = [
  ['lights_cm', '1.0.0', { PointLight: 'point_light', SpotLight: 'spot_light' }],
  ['optics', '1.0.0', { POINT: 'light', SPOT: 'light', Light: 'light', Camera: 'camera' }],
  ['scene_m', '1.0.0', scene],
  ['scene_m', '1.1.0', scene],
];
const base = 'e8ff7493e6b62be4c5ec7e10490d49bd9771118c';

function git(...args) {
  try {
    return execFileSync('git', args, { cwd: REPO, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  } catch {
    throw blocked(`cannot read the base commit ${base}`);
  }
}

function retiredManifests() {
  const paths = git('grep', '-lE', '"(MeshInstance3D|SPOT|PointLight)":', base, '--', 'packs/*/pack.json').split('\n');
  const candidates = paths.map(path => JSON.parse(git('show', path)));
  return packs.map(([name, version, words]) => {
    const matches = candidates.filter(pack => pack.version === version &&
      Object.keys(pack.aliases).sort().join() === Object.keys(words).sort().join());
    if (matches.length !== 1) throw blocked(`expected one base manifest for ${name}@${version}`);
    return matches[0];
  });
}

function read(dir, file) {
  if (!file || !existsSync(join(dir, file))) throw blocked(`missing ${file} in ${dir.slice(root.length + 1)}`);
  return JSON.parse(readFileSync(join(dir, file), 'utf8'));
}

function checkTargets(name, version, aliases, manifest, recipes) {
  assert.deepEqual([manifest.name, manifest.version], [name, version]);
  const targets = Object.fromEntries(Object.entries(aliases).map(([word, kind]) => [word, `${name}.${kind}@1`]));
  assert.deepEqual(Object.fromEntries(Object.entries(manifest.aliases).map(([word, row]) => [word, row.target])), targets);
  assert.deepEqual(Object.keys(recipes).sort(), [...new Set(Object.values(targets))].sort());
  for (const [kind, recipe] of Object.entries(recipes)) {
    assert.equal(recipe.id, kind.split('@')[0]);
    assert.equal(recipe.version, version.slice(0, -2));
  }
  return targets;
}

test('AC1 #5539.92f4e7cb the four published folders, recipes, aliases and class mappings agree and the old keys are gone', () => {
  const folders = readdirSync(root);
  const retired = retiredManifests();
  const remaining = folders.filter(dir => retired.some(pack => dir.startsWith(`${pack.name}-`)));
  assert.equal(remaining.length, 0, 'the retired folders must be absent');
  for (const [name, version, aliases] of packs) {
    const dir = join(root, `${name}-${version}`);
    const manifest = read(dir, 'pack.json');
    const recipes = Object.fromEntries(Object.entries(manifest.recipes).map(([kind, file]) => [kind, read(dir, file)]));
    const check = () => checkTargets(name, version, aliases, manifest, recipes);
    const targets = check();
    if (name === 'scene_m') {
      const rows = read(dir, manifest.census).names.filter(row => row.state === 'mapped');
      assert.deepEqual(Object.fromEntries(rows.map(row => [row.name, row.target])), targets);
    }
    if (name === 'lights_cm') {
      const { PointLight, SpotLight } = manifest.aliases;
      [PointLight.target, SpotLight.target] = [SpotLight.target, PointLight.target];
      assert.throws(check, /lights_cm\.point_light/);
    }
    if (name === 'optics') {
      const camera = retired.find(pack => pack.aliases.Camera).aliases.Camera.target.split('@')[0];
      recipes['optics.camera@1'].id = camera;
      assert.throws(check, { name: 'AssertionError', actual: camera, expected: 'optics.camera' });
    }
  }
});

test('AC2 #5539.7172c4cb one document pins the spot at 400 lm, radiant point at 6830 lm and ranged point at 8 m', async t => {
  const pins = ['deepbuild/lights_cm@1.0.0', 'deepbuild/optics@1.0.0', 'deepbuild/scene_m@1.1.0'];
  const installed = pins.map(pin => {
    const [id, version] = pin.split('@');
    const dir = join(root, `${id.split('/')[1]}-${version}`);
    assert.ok(existsSync(join(dir, 'pack.json')), `BLOCKED missing ${pin}`);
    return { id, dir };
  });
  const evidence = mkdtempSync(join(tmpdir(), 'recipes-5539-'));
  t.after(() => rmSync(evidence, { recursive: true, force: true }));
  const show = openLineProgram(suppliedOrBuiltBinary('deep-show'), ['run'], 'deep-show run');
  t.after(() => show.close());
  const doc = '01JB5539D00000000000000001';
  const item = (id, order, kind, params) => ({ id, name: id, order, kind, params });
  const document = {
    format: 1, profile: 'scene', title: 'Light conversions', description: 'Three light recipes', size: [640, 360], camera: 'cam',
    requires: { modules: { scene3d: '^1' } }, packs: pins,
    items: {
      cam: item('cam', 'a000', 'camera@1', { projection: 'perspective', position: [6, 5, 8], target: [0, 0, 0], fov: 40 }),
      cone: item('cone', 'a001', 'lights_cm.spot_light@1', { Intensity: 100, IntensityUnits: 'Lumens', OuterConeAngle: 60 }),
      watts: item('watts', 'a002', 'optics.light@1', { type: 'POINT', energy: 10 }),
      radius: item('radius', 'a003', 'scene_m.omni_light_3d@1', { light_intensity_lumens: 800, omni_range: 8 }),
    },
  };
  const answer = await show.send({
    evidence, packs: installed, docs: { [doc]: { panel: 'p' } }, panels: { p: { rect: [0, 0, 800, 600] } },
    sessions: { s: { thread: 'th', name: 'Light conversions', process: { pid: 4100, start: 1000 } } },
    processes: [{ pid: 1, ppid: 0, start: 0 }, { pid: 3001, ppid: 1, start: 110 }, { pid: 4100, ppid: 3001, start: 1000 }],
    calls: [{ call: 'deep_show', session: 's', doc, document, include: ['issues'] }],
  }, 'deep_show');
  const revision = answer.replies?.[0];
  if (!answer.ok || !revision) throw blocked(brief(answer));
  assert.equal(revision.outcome, 'presented', brief(revision));
  function light(id, kind) {
    const row = revision.expansions?.find(r => r.instance === id);
    if (!row?.derived) throw blocked(`missing expansion of ${id}`);
    const items = Object.values(row.derived);
    assert.deepEqual(items.map(i => i.kind), [kind]);
    return items[0].params;
  }
  const power = light('cone', 'light.spot@1').power;
  assert.ok(Number.isFinite(power) && Math.abs(power - 400) < 1e-9, `100 lm at 60° gave ${power} whole-sphere lm`);
  assert.equal(light('watts', 'light.point@1').power, 6830);
  assert.equal(light('radius', 'light.point@1').range, 8);
});

test('AC3 #5539.cd90e270 recipe descriptions and joint naming use descriptive terms', () => {
  const former = git('grep', '-E', 'joint.*spellings', base, '--', 'docs/canvas-primitives.md');
  const terms = former.match(/\(([^()]+) spellings\)/)?.[1].split(/, | and /);
  if (terms?.length !== 4) throw blocked('missing base joint naming examples');
  const names = new RegExp(`\\b(${[...terms, ...retiredManifests().map(pack => pack.name)].join('|')})\\b`, 'i');
  const design = readFileSync(join(REPO, 'docs/canvas-primitives.md'), 'utf8');
  const mapping = design.split('\n').filter(line => line.includes('bone_map') && line.includes('joint'));
  assert.ok(mapping.length, 'BLOCKED missing joint naming explanation');
  assert.equal(mapping.some(line => names.test(line)), false, 'joint names must be described without product names');
  for (const [name, version] of packs) {
    const dir = join(root, `${name}-${version}`);
    const manifest = read(dir, 'pack.json');
    assert.doesNotMatch(manifest.description, names);
    for (const file of Object.values(manifest.recipes)) assert.doesNotMatch(read(dir, file).description, names);
    for (const alias of Object.values(manifest.aliases)) assert.doesNotMatch(alias.conversion, names);
  }
});
