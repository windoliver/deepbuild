import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { homedir } from 'node:os';
import { join } from 'node:path';
const [vendor, runner, out] = process.argv.slice(2);
const digest = (path) => createHash('sha256').update(readFileSync(path)).digest('hex').slice(0, 16);
const require = createRequire(import.meta.url);
const validator = require(join(homedir(), '.cache/deepbuild-acceptance/gltf-validator-2.0.0-dev.3.10/package/index.js'));
const dir = join(vendor, 'files/io_tests/fbx');
mkdirSync(out, { recursive: true });
function reference(name) {
  const text = readFileSync(join(dir, 'reference', name.replace(/\.fbx$/, '.txt')), 'utf8');
  if (/^Error during import/m.test(text)) return { fails: true, why: text.match(/^Error during import.*$/m)[0] };
  const meshes = {};
  for (const m of text.matchAll(/^- Mesh '(.*)' vtx:(\d+) face:(\d+) loop:(\d+)/gm)) meshes[m[1]] = { faces: +m[3], loops: +m[4] };
  let triangles = 0, objects = 0;
  for (const o of text.matchAll(/^- Obj '(.*)' MESH data:'([^']*)'/gm)) { const m = meshes[o[2]]; if (m) { triangles += m.loops - 2 * m.faces; objects++; } }
  return { fails: false, triangles, objects };
}
function glbFacts(bytes) {
  const json = JSON.parse(bytes.subarray(20, 20 + bytes.readUInt32LE(12)).toString());
  const triangles = (json.meshes ?? []).reduce((n, m) => n + m.primitives.reduce((t, p) => t + json.accessors[p.attributes.POSITION].count / 3, 0), 0);
  return { triangles, nodes: json.nodes?.length ?? 0, images: json.images?.length ?? 0 };
}
const rows = [];
for (const name of readdirSync(dir).filter((f) => f.endsWith('.fbx')).sort()) {
  if (!existsSync(join(dir, 'reference', name.replace(/\.fbx$/, '.txt')))) { rows.push({ name, file: digest(join(dir, name)), verdict: 'no reference' }); continue; }
  const want = reference(name);
  const glb = join(out, name.replace(/\.fbx$/, '.glb'));
  const ran = spawnSync(join(runner, 'fbx/fbx-convert'), [join(dir, name), glb], { encoding: 'utf8', cwd: dir });
  const ok = ran.status === 0 && existsSync(glb);
  const row = { name, file: digest(join(dir, name)), want, converted: ok, message: ok ? undefined : (ran.stderr || ran.stdout).trim() };
  if (want.fails) row.verdict = ok ? 'FAIL: upstream refuses it, ours converts it' : 'PASS';
  else if (!ok) row.verdict = want.triangles === 0 && /holds no mesh/.test(row.message) ? 'PASS' : 'FAIL: ours refuses it';
  else {
    const bytes = readFileSync(glb);
    const v = await validator.validateBytes(new Uint8Array(bytes), { maxIssues: 20 });
    row.got = { ...glbFacts(bytes), errors: v.issues.numErrors, warnings: v.issues.numWarnings, first: v.issues.messages.filter((m) => m.severity === 0).slice(0, 3).map((m) => `${m.code} ${m.pointer ?? ''}`) };
    const problems = [];
    if (row.got.errors) problems.push(`${row.got.errors} validator errors`);
    if (row.got.triangles !== want.triangles) problems.push(`${row.got.triangles} triangles, upstream ${want.triangles}`);
    row.verdict = problems.length ? `FAIL: ${problems.join('; ')}` : 'PASS';
  }
  rows.push(row);
}
writeFileSync(join(out, 'fbx-oracle.json'), `${JSON.stringify(rows.map(({ name, message, ...r }) => ({ ...r, ...(message ? { message: message.split(name).join('<file>').replace(/(names the (?:texture|image|material library)) .*?, which/, '$1 <a file no oracle file holds>, which') } : {}) })), null, 2)}\n`);
for (const r of rows) console.log(`${r.verdict.padEnd(6).slice(0, 80)}  ${r.name}${r.got ? `  tri ${r.got.triangles}/${r.want.triangles} img ${r.got.images}` : ''}${r.message ? `  (${r.message.slice(0, 90)})` : ''}`);
const count = (p) => rows.filter((r) => r.verdict.startsWith(p)).length;
console.log(`PASS ${count('PASS')}  FAIL ${count('FAIL')}  no reference ${count('no reference')}  of ${rows.length}`);
