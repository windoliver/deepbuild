import { spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const REPO = fileURLToPath(new URL('../../../', import.meta.url));
export const STEP = 'scripts/tool-versions.mjs';

export function cleanEnv(extra = {}) {
  const env = { ...process.env };
  for (const name of Object.keys(env)) if (name.startsWith('DEEP_') || name === 'NODE_TEST_CONTEXT' || name === 'CARGO_TARGET_DIR') delete env[name];
  return { ...env, NO_COLOR: '1', ...extra };
}

export function scratch(t, name) {
  const dir = mkdtempSync(join(tmpdir(), `acceptance-1996-${name}-`));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

export function write(root, path, text) {
  const file = join(root, path);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, text);
}

export function runStep(args) {
  // deadline: the step reruns a few stub fixtures of a few hundred bytes each, which take seconds; two minutes is far past that.
  const run = spawnSync(process.execPath, [STEP, ...args], { cwd: REPO, encoding: 'utf8', env: cleanEnv(), timeout: 120_000, maxBuffer: 1 << 26 });
  const output = `${run.stdout ?? ''}${run.stderr ?? ''}`;
  return { status: run.status, stdout: run.stdout ?? '', output, shown: `exit ${run.status}${run.error ? ` (${run.error.message})` : ''}\n${output}` };
}

export const lines = (text) => text.split('\n');
export const linesStarting = (text, start) => lines(text).filter((l) => l.startsWith(start));
export const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const PARAMS = { type: 'object', properties: {}, additionalProperties: false };

export function plugin(root, { folder, kind, tool, version, inputs, outputs, fixtures, delta, run }) {
  const at = `packages/jobs/${folder}`;
  write(root, `${at}/deepbuild.json`, `${JSON.stringify({
    id: `test/${folder}`,
    version: '1.0.0',
    digest: `d1:${'0'.repeat(64)}`,
    checks: [],
    jobs: [kind],
    job_tools: [{ kind, tool: `${tool}@${version}` }],
    requires: { preview: ['deep.registerJob', 'deep.registerJobTool'] },
  }, null, 2)}\n`);
  const job = {
    schema: { params: PARAMS, inputs },
    outputs,
    key: ['tool', 'params', 'inputs'],
    output_checks: [],
    qualification: { fixtures },
    ...(delta ? { delta } : {}),
  };
  const toolEntry = { tool: `${tool}@${version}`, params: PARAMS, run: { dir: 'tool', entry: 'run.mjs' }, qualification: { same_bytes: true } };
  write(root, `${at}/index.ts`, [
    'export default async function (deep: any): Promise<void> {',
    `  await deep.registerJob(${JSON.stringify(kind)}, ${JSON.stringify(job)});`,
    `  await deep.registerJobTool(${JSON.stringify(kind)}, ${JSON.stringify(toolEntry)});`,
    '}',
    '',
  ].join('\n'));
  write(root, `${at}/tool/run.mjs`, run);
}

export function breakFile(root, name, { tool, from, to, bounds }) {
  write(root, `contracts/tool-breaks/${name}.txt`, [`tool: ${tool}`, `from: ${from}`, `to: ${to}`, ...bounds.map(([measure, value]) => `bound: ${measure} ${value}`), ''].join('\n'));
}

export const ROW_FIXTURES = [
  { name: 'fx-alpha', params: {}, inputs: { text: 'alpha\nant\n' }, expect: {} },
  { name: 'fx-beta', params: {}, inputs: { text: 'beta\nbee\nbird\n' }, expect: {} },
  { name: 'fx-gamma', params: {}, inputs: { text: 'gamma\ngoat\n' }, expect: {} },
];

export function rowsTool(flip) {
  return [
    "import { readFileSync } from 'node:fs';",
    "const { inputs } = JSON.parse(readFileSync(0, 'utf8'));",
    "const text = Buffer.from(inputs.text, 'base64').toString('utf8');",
    "const rows = Buffer.from(text.split('\\n').filter(Boolean).map((w, i) => `${i},${w.toUpperCase()}`).join('\\n') + '\\n', 'utf8');",
    flip ? "if (text.startsWith('beta')) rows[rows.length - 2] ^= 1;" : '',
    "process.stdout.write(JSON.stringify({ outputs: { rows: rows.toString('base64') } }));",
    '',
  ].join('\n');
}

export function rowsPlugin(root, version, flip = false) {
  plugin(root, {
    folder: 'stub-rows', kind: 'test.rows', tool: 'stub-rows', version,
    inputs: { text: { media: 'text/plain' } }, outputs: { rows: { media: 'text/csv' } },
    fixtures: ROW_FIXTURES, delta: { rows: 'changed_rows' }, run: rowsTool(flip),
  });
}

export const TURNED = 129;
export const TURN_DEG = 0.35;
const TRIANGLES = 100;

export function cornersGlb() {
  const corners = TRIANGLES * 3;
  const pos = new Float32Array(corners * 3), nor = new Float32Array(corners * 3), uv = new Float32Array(corners * 2), tan = new Float32Array(corners * 4);
  for (let t = 0; t < TRIANGLES; t++) {
    const x = t % 10, y = Math.floor(t / 10);
    const tri = t % 2 === 0 ? [[x, y], [x + 1, y], [x, y + 1]] : [[x + 1, y], [x + 1, y + 1], [x, y + 1]];
    tri.forEach(([px, py], k) => {
      const c = t * 3 + k;
      pos.set([px / 10, py / 10, 0], c * 3);
      nor.set([0, 0, 1], c * 3);
      uv.set([px / 10, py / 10], c * 2);
      tan.set([1, 0, 0, 1], c * 4);
    });
  }
  const parts = [pos, nor, uv, tan].map((a) => Buffer.from(a.buffer));
  const views = [];
  let offset = 0;
  for (const p of parts) { views.push({ buffer: 0, byteOffset: offset, byteLength: p.length, target: 34962 }); offset += p.length; }
  const bin = Buffer.concat(parts);
  const gltf = {
    asset: { version: '2.0' },
    scene: 0, scenes: [{ nodes: [0] }], nodes: [{ mesh: 0 }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0, NORMAL: 1, TEXCOORD_0: 2, TANGENT: 3 }, mode: 4 }] }],
    buffers: [{ byteLength: bin.length }],
    bufferViews: views,
    accessors: [
      { bufferView: 0, componentType: 5126, count: corners, type: 'VEC3', min: [0, 0, 0], max: [1, 1, 0] },
      { bufferView: 1, componentType: 5126, count: corners, type: 'VEC3' },
      { bufferView: 2, componentType: 5126, count: corners, type: 'VEC2' },
      { bufferView: 3, componentType: 5126, count: corners, type: 'VEC4' },
    ],
  };
  let json = Buffer.from(JSON.stringify(gltf), 'utf8');
  if (json.length % 4) json = Buffer.concat([json, Buffer.alloc(4 - (json.length % 4), 0x20)]);
  const head = Buffer.alloc(12);
  head.write('glTF', 0, 'latin1'); head.writeUInt32LE(2, 4); head.writeUInt32LE(12 + 8 + json.length + 8 + bin.length, 8);
  const chunk = (type, body) => { const h = Buffer.alloc(8); h.writeUInt32LE(body.length, 0); h.writeUInt32LE(type, 4); return Buffer.concat([h, body]); };
  return Buffer.concat([head, chunk(0x4e4f534a, json), chunk(0x004e4942, bin)]);
}

export function tangentsTool(turn) {
  return [
    "import { readFileSync } from 'node:fs';",
    "const { inputs } = JSON.parse(readFileSync(0, 'utf8'));",
    "const glb = Buffer.from(inputs.mesh, 'base64');",
    ...(turn ? [
      'const jsonLength = glb.readUInt32LE(12);',
      "const gltf = JSON.parse(glb.subarray(20, 20 + jsonLength).toString('utf8'));",
      'const binAt = 20 + jsonLength + 8;',
      'const accessor = gltf.accessors[gltf.meshes[0].primitives[0].attributes.TANGENT];',
      'const view = gltf.bufferViews[accessor.bufferView];',
      'const at = binAt + (view.byteOffset ?? 0) + (accessor.byteOffset ?? 0);',
      `const r = ${TURN_DEG} * Math.PI / 180, c = Math.cos(r), s = Math.sin(r);`,
      `for (let i = 0; i < ${TURNED * 2}; i += 2) { const o = at + i * 16; const x = glb.readFloatLE(o), y = glb.readFloatLE(o + 4); glb.writeFloatLE(x * c - y * s, o); glb.writeFloatLE(x * s + y * c, o + 4); }`,
    ] : []),
    "process.stdout.write(JSON.stringify({ outputs: { mesh: glb.toString('base64') } }));",
    '',
  ].join('\n');
}

export function tangentsPlugin(root, version, turn) {
  plugin(root, {
    folder: 'stub-tangents', kind: 'test.tangents', tool: 'stub-tangents', version,
    inputs: { mesh: { media: 'model/gltf-binary' } }, outputs: { mesh: { media: 'model/gltf-binary' } },
    fixtures: [{ name: 'corners-mesh', params: {}, inputs: { mesh: { base64: cornersGlb().toString('base64') } }, expect: {} }],
    delta: { mesh: 'tangent_angle' }, run: tangentsTool(turn),
  });
}

export function plainPlugin(root, version, lower) {
  plugin(root, {
    folder: 'stub-plain', kind: 'test.plain', tool: 'stub-plain', version,
    inputs: { text: { media: 'text/plain' } }, outputs: { text: { media: 'text/plain' } },
    fixtures: [
      { name: 'fx-one', params: {}, inputs: { text: 'one' }, expect: {} },
      { name: 'fx-two', params: {}, inputs: { text: 'two' }, expect: {} },
    ],
    run: [
      "import { readFileSync } from 'node:fs';",
      "const { inputs } = JSON.parse(readFileSync(0, 'utf8'));",
      "const text = Buffer.from(inputs.text, 'base64').toString('utf8');",
      `const out = ${lower ? "text.toLowerCase() + '.'" : 'text.toUpperCase()'};`,
      "process.stdout.write(JSON.stringify({ outputs: { text: Buffer.from(out, 'utf8').toString('base64') } }));",
      '',
    ].join('\n'),
  });
}

export function releaseCommands() {
  const script = "const { releaseLanes } = await import('./scripts/lanes.mjs'); process.stdout.write(JSON.stringify(releaseLanes.map((l) => ({ name: l.name, commands: (l.commands ?? []).map((c) => c.slice(1)) }))));";
  // deadline: importing scripts/lanes.mjs reads a few lists and takes under a second; a minute is far past that.
  const run = spawnSync(process.execPath, ['--input-type=module', '-e', script], { cwd: REPO, encoding: 'utf8', env: cleanEnv(), timeout: 60_000 });
  try { return { lanes: JSON.parse(run.stdout), shown: run.stdout }; } catch { return { lanes: [], shown: `exit ${run.status}\n${run.stdout}${run.stderr}` }; }
}

export function lockedBasisu(lockText) {
  const m = /\[\[package\]\]\nname = "basisu"\nversion = "([^"]+)"/.exec(lockText);
  return m ? m[1] : null;
}

export function otherVersion(version) {
  const [major, minor] = version.split('.').map(Number);
  return `${major}.${minor + 1}.0`;
}

export function plantedLockTree(root) {
  const lock = readFileSync(join(REPO, 'Cargo.lock'), 'utf8');
  const pinned = lockedBasisu(lock);
  const other = otherVersion(pinned);
  cpSync(join(REPO, 'crates/deep-codecs'), join(root, 'crates/deep-codecs'), { recursive: true });
  write(root, 'Cargo.lock', lock.replace(`name = "basisu"\nversion = "${pinned}"`, `name = "basisu"\nversion = "${other}"`));
  write(root, 'Cargo.toml', readFileSync(join(REPO, 'Cargo.toml'), 'utf8'));
  const toml = join(root, 'crates/deep-codecs/Cargo.toml');
  writeFileSync(toml, readFileSync(toml, 'utf8').replace(/^basisu = .*$/m, `basisu = "=${other}"`));
  const maps = join(root, 'crates/deep-codecs/src/maps.rs');
  const old = `pub const TRANSCODER: &str = "basisu ${pinned}";`;
  const text = readFileSync(maps, 'utf8');
  const defined = /^pub (const|static) TRANSCODER\b.*$/m;
  writeFileSync(maps, defined.test(text) ? text.replace(defined, old) : `${text}\n${old}\n`);
  return { pinned, other };
}

export function runLint(root) {
  const args = [STEP, 'lint', ...(root ? ['--root', root] : [])];
  // deadline: the lint reads a lock file and one crate's sources, which takes under a second; a minute is far past that.
  const run = spawnSync(process.execPath, args, { cwd: REPO, encoding: 'utf8', env: cleanEnv(), timeout: 60_000 });
  const output = `${run.stdout ?? ''}${run.stderr ?? ''}`;
  return { status: run.status, stdout: run.stdout ?? '', shown: `exit ${run.status}\n${output}` };
}

export function cargoKtx2Test() {
  const args = ['scripts/throttle.mjs', 'build', '--', 'cargo', 'test', '--locked', '-p', 'deep-codecs', '--test', 'acceptance_1996_transcoder_key'];
  // deadline: a cold build of deep-codecs and its dev-dependencies under the build throttle took minutes, not a quarter hour.
  const run = spawnSync(process.execPath, args, { cwd: REPO, encoding: 'utf8', env: cleanEnv(), timeout: 15 * 60_000, maxBuffer: 1 << 28 });
  const output = `${run.stdout ?? ''}${run.stderr ?? ''}`;
  return { status: run.status, output, shown: `exit ${run.status}${run.error ? ` (${run.error.message})` : ''}\n${output.split('\n').slice(-40).join('\n')}` };
}
