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
const DEFAULTS = { obj: ['y', '1'], stl: ['z', '0.001'], ply: ['y', '1'] };
const { TOOLS } = await import(join(runner, 'tools.mjs'));
mkdirSync(out, { recursive: true });
function reference(path) {
  const text = readFileSync(path, 'utf8');
  if (/^Error during import/m.test(text)) return { fails: true };
  const meshes = {};
  for (const m of text.matchAll(/^- Mesh '([^']*)' vtx:(\d+) face:(\d+) loop:(\d+)/gm)) meshes[m[1]] = { faces: +m[3], loops: +m[4] };
  let triangles = 0;
  for (const o of text.matchAll(/^- Obj '[^']*' MESH data:'([^']*)'/gm)) { const m = meshes[o[1]]; if (m) triangles += m.loops - 2 * m.faces; }
  return { fails: false, triangles };
}
function triangles(bytes) {
  const json = JSON.parse(bytes.subarray(20, 20 + bytes.readUInt32LE(12)).toString());
  let n = 0;
  const count = (node) => { const x = json.nodes[node]; if (x.mesh !== undefined) for (const p of json.meshes[x.mesh].primitives) n += (p.indices !== undefined ? json.accessors[p.indices].count : json.accessors[p.attributes.POSITION].count) / 3; (x.children ?? []).forEach(count); };
  for (const s of json.scenes ?? []) s.nodes.forEach(count);
  return n;
}
const rows = [];
for (const kind of ['obj', 'stl', 'ply']) {
  const dir = join(vendor, 'files/io_tests', kind);
  for (const name of readdirSync(dir).filter((f) => f.toLowerCase().endsWith('.' + kind)).sort()) {
    const ref = join(dir, 'reference', name.replace(/\.[^.]+$/, '.txt'));
    if (!existsSync(ref)) { rows.push({ kind, name, file: digest(join(dir, name)), verdict: 'no reference' }); continue; }
    const want = reference(ref);
    const glb = join(out, name + '.glb');
    const ran = spawnSync(TOOLS.mesh.binary, ['-b', '--factory-startup', '--python-exit-code', '1', '--python', TOOLS.mesh.script, '--', join(dir, name), glb, kind, ...DEFAULTS[kind]], { encoding: 'utf8' });
    const ok = ran.status === 0 && existsSync(glb);
    const message = ok ? undefined : (ran.stderr.split('\n').filter((l) => l.trim()).slice(-1)[0] ?? `exit ${ran.status}`);
    const row = { kind, name, file: digest(join(dir, name)), want, converted: ok, message };
    if (want.fails) row.verdict = ok ? 'FAIL: upstream refuses it, ours converts it' : 'PASS';
    else if (!ok) row.verdict = want.triangles === 0 && /no mesh with faces/.test(message) ? 'PASS' : 'FAIL: ours refuses it';
    else {
      const bytes = readFileSync(glb);
      const v = await validator.validateBytes(new Uint8Array(bytes), { maxIssues: 20 });
      row.got = { triangles: triangles(bytes), errors: v.issues.numErrors, first: v.issues.messages.filter((m) => m.severity === 0).slice(0, 2).map((m) => m.code) };
      const p = [];
      if (row.got.errors) p.push(`${row.got.errors} validator errors ${row.got.first.join(' ')}`);
      if (row.got.triangles !== want.triangles) p.push(`${row.got.triangles} triangles, upstream ${want.triangles}`);
      row.verdict = p.length ? `FAIL: ${p.join('; ')}` : 'PASS';
    }
    rows.push(row);
  }
}
writeFileSync(join(out, 'mesh-oracle.json'), `${JSON.stringify(rows.map(({ name, message, ...r }) => ({ ...r, ...(message ? { message: message.split(name).join('<file>').replace(/(names the (?:texture|image|material library)) .*?, which/, '$1 <a file no oracle file holds>, which') } : {}) })), null, 2)}\n`);
for (const r of rows) if (!r.verdict.startsWith('PASS')) console.log(`${r.verdict}  ${r.kind}/${r.name}${r.message ? `  (${r.message.slice(0, 120)})` : ''}`);
for (const k of ['obj', 'stl', 'ply']) { const rs = rows.filter((r) => r.kind === k); console.log(`${k}: PASS ${rs.filter((r) => r.verdict === 'PASS').length}  FAIL ${rs.filter((r) => r.verdict.startsWith('FAIL')).length}  no reference ${rs.filter((r) => r.verdict === 'no reference').length}`); }
