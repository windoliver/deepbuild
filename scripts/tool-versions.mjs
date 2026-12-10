import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, statSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { primitivesOf, readGlb } from '../packages/jobs/engine/check/glb.mjs';
import { readPng } from '../packages/jobs/engine/check/png.mjs';

const repo = fileURLToPath(new URL('..', import.meta.url));
const flag = (name) => {
  const at = process.argv.indexOf(`--${name}`);
  return at < 0 ? undefined : resolve(process.argv[at + 1]);
};
const root = flag('root') ?? repo;
let status = 0;
const say = (verdict, line) => {
  console.log(`${verdict} ${line}`);
  status = Math.max(status, verdict === 'FAIL' ? 2 : verdict === 'PASS' ? 0 : 1);
};
const done = () => process.exit([0, 3, 1][status]);
const host = {};

function lint() {
  const crate = join(root, 'crates/deep-codecs');
  if (!existsSync(join(root, 'Cargo.lock')) || !existsSync(join(crate, 'src/maps.rs'))) return say('BLOCKED', `key versions: ${root} holds no Cargo.lock and crates/deep-codecs to compare`);
  const locked = /\[\[package\]\]\nname = "basisu"\nversion = "([^"]+)"/.exec(readFileSync(join(root, 'Cargo.lock'), 'utf8'))?.[1];
  if (!locked) return say('FAIL', 'key versions: Cargo.lock pins no basisu');
  const sources = (dir) => readdirSync(dir).flatMap((f) => (statSync(join(dir, f)).isDirectory() ? sources(join(dir, f)) : f.endsWith('.rs') ? [join(dir, f)] : []));
  const bad = [];
  for (const file of [join(crate, 'build.rs'), ...sources(join(crate, 'src'))].filter(existsSync)) {
    for (const m of readFileSync(file, 'utf8').matchAll(/"basisu[ @]v?(\d+\.\d+\.\d+[^"]*)"/g)) bad.push(`${file.slice(root.length + 1)}: the key names basisu ${m[1]}, written by hand, where Cargo.lock pins basisu ${locked}`);
  }
  if (!/TRANSCODER: &str = concat!\("basisu ", env!\("DEEP_BASISU_VERSION"\)\)/.test(readFileSync(join(crate, 'src/maps.rs'), 'utf8'))) bad.push(`crates/deep-codecs/src/maps.rs: TRANSCODER isn't read from the lock file's basisu ${locked} (env DEEP_BASISU_VERSION, set by build.rs)`);
  for (const b of bad) say('FAIL', `key versions: ${b}`);
  if (bad.length) console.log("  Fix: name the transcoder as `concat!(\"basisu \", env!(\"DEEP_BASISU_VERSION\"))`, which build.rs reads from Cargo.lock.");
  else say('PASS', `key versions: the transcoder a map's key names is Cargo.lock's basisu ${locked}`);
}

async function toolsOf(tree) {
  const jobs = join(tree, 'packages/jobs');
  const tools = new Map();
  for (const name of existsSync(jobs) ? readdirSync(jobs).sort() : []) {
    const folder = join(jobs, name);
    if (!existsSync(join(folder, 'deepbuild.json')) || !existsSync(join(folder, 'index.ts'))) continue;
    const kinds = {};
    const held = [];
    const deep = new Proxy({ registerJob: async (kind, job) => { kinds[kind] = job; }, registerJobTool: async (kind, tool) => { held.push({ kind, tool }); } }, { get: (t, k) => t[k] ?? (async () => undefined) });
    try {
      await (await import(pathToFileURL(join(folder, 'index.ts')).href)).default(deep);
    } catch (e) {
      say('BLOCKED', `tool versions: ${folder.slice(tree.length + 1)} didn't register its job tools: ${e.message}`);
      continue;
    }
    for (const { kind, tool } of held) {
      const at = tool.tool.lastIndexOf('@');
      tools.set(`${kind} ${tool.tool.slice(0, at)}`, { name: tool.tool.slice(0, at), version: tool.tool.slice(at + 1), kind, job: kinds[kind], params: tool.params, run: tool.run, folder });
    }
  }
  return tools;
}

function lastRelease() {
  const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 1 << 28 }).trim();
  const head = git('rev-parse', 'HEAD');
  const tag = git('tag', '--list', 'release/*', '--merged', 'HEAD', '--sort=-v:refname').split('\n').find((t) => /^release\/\d+(\.\d+)*$/.test(t) && git('rev-parse', `${t}^{commit}`) !== head);
  if (!tag) return null;
  const dir = mkdtempSync(join(tmpdir(), 'deep-tool-versions-'));
  process.on('exit', () => rmSync(dir, { recursive: true, force: true }));
  execFileSync('sh', ['-c', 'git -C "$1" archive "$2" packages/jobs | tar -x -C "$3"', 'sh', root, tag, dir]);
  if (existsSync(join(root, 'node_modules'))) symlinkSync(join(root, 'node_modules'), join(dir, 'node_modules'), 'dir');
  return { dir, tag };
}

function runTool(name, tool, job, fixture) {
  if (!tool.run?.dir || !tool.run?.entry) return { why: `${name}@${tool.version} runs no files of its own here` };
  let input;
  try {
    input = JSON.stringify({ params: host.paramsOf(job.schema.params, fixture.params), inputs: host.encodedInputs(host.fixtureInputs(job.schema.inputs, fixture.inputs)) });
  } catch (e) {
    return { why: `${fixture.name} isn't a fixture ${name} can run: ${e.message}` };
  }
  const dir = realpathSync(join(tool.folder, tool.run.dir));
  const env = { PATH: '/usr/bin:/bin', HOME: dir, DEEP_TARGET_TRIPLE: `${process.arch}-${process.platform}` };
  const r = spawnSync(process.execPath, [join(dir, tool.run.entry)], { cwd: dir, env, input, encoding: 'utf8', timeout: 600_000, maxBuffer: 1 << 30 });
  try {
    if (r.status !== 0) throw Error();
    const { outputs } = JSON.parse(r.stdout);
    return { outputs: Object.fromEntries(Object.entries(outputs).map(([o, b]) => [o, Buffer.from(b, 'base64')])) };
  } catch {
    return { why: `${name}@${tool.version} gave no outputs on ${fixture.name} (exit ${r.status}): ${(r.stderr || r.error?.message || '').trim().split('\n').at(-1)}` };
  }
}

const MEASURES = {
  changed_rows(a, b) {
    const [x, y] = [a, b].map((o) => o.toString('utf8').split('\n'));
    const rows = Math.max(x.length, y.length) - Number(x.at(-1) === '' && y.at(-1) === '');
    const k = Array.from({ length: rows }, (_, i) => x[i] !== y[i]).filter(Boolean).length;
    return { value: k, text: `${k} of ${rows} rows` };
  },
  tangent_angle(a, b) {
    const [x, y] = [a, b].map(corners);
    if (x.length !== y.length) return { value: Infinity, text: `the meshes have ${x.length} and ${y.length} corners` };
    const flipped = x.filter((t, i) => Math.sign(t[3]) !== Math.sign(y[i][3])).length;
    if (flipped) return { value: Infinity, text: `handedness flipped at ${flipped} corners` };
    let largest = 0, turned = 0;
    for (let i = 0; i < x.length; i++) {
      const [u, v] = [x[i].slice(0, 3), y[i].slice(0, 3)];
      if (u.every((n, c) => n === v[c])) continue;
      turned++;
      const dot = u.reduce((s, n, c) => s + n * v[c], 0) / Math.hypot(...u) / Math.hypot(...v);
      largest = Math.max(largest, (Math.acos(Math.min(1, Math.max(-1, dot))) * 180) / Math.PI);
    }
    return { value: largest, text: `${round(largest)} deg largest, at ${turned} corners` };
  },
  sampled_distance(a, b) {
    const [x, y] = [a, b].map(triangles);
    if (x.length !== y.length) return { value: Infinity, text: `the files hold ${x.length} and ${y.length} meshes` };
    const d = Math.max(0, ...x.map((m, i) => Math.max(farthest(m, y[i]), farthest(y[i], m))));
    return { value: d, text: `${round(d)} largest, both ways` };
  },
  texel_difference(a, b) {
    const [x, y] = [a, b].map((o) => readPng(o, 'the output'));
    if (x.width !== y.width || x.height !== y.height) return { value: Infinity, text: `the images are ${x.width}x${x.height} and ${y.width}x${y.height}` };
    const d = x.pixels.reduce((m, v, i) => Math.max(m, Math.abs(v - y.pixels[i])), 0);
    return { value: d, text: `${d} of 255 largest` };
  },
};
const round = (v) => Number(v.toFixed(6));
function corners(bytes) {
  const glb = readGlb(bytes);
  return (glb.json.meshes ?? []).flatMap((_, m) => primitivesOf(glb, m).flatMap((p) => p.indices.map((i) => p.attributes.TANGENT?.values[i] ?? [0, 0, 0, 1])));
}
function triangles(bytes) {
  const glb = readGlb(bytes);
  return (glb.json.meshes ?? []).map((_, m) => primitivesOf(glb, m).flatMap((p) => Array.from({ length: p.indices.length / 3 }, (_, t) => [0, 1, 2].map((k) => p.attributes.POSITION.values[p.indices[t * 3 + k]]))));
}
function farthest(from, to) {
  const mid = (...ps) => [0, 1, 2].map((c) => ps.reduce((s, p) => s + p[c], 0) / ps.length);
  let d = 0;
  for (const [a, b, c] of from) for (const p of [a, b, c, mid(a, b), mid(b, c), mid(c, a), mid(a, b, c)]) d = Math.max(d, Math.min(...to.map((t) => toTriangle(p, t))));
  return to.length ? d : Infinity;
}
function toTriangle(p, [a, b, c]) {
  const sub = (u, v) => u.map((x, i) => x - v[i]), dot = (u, v) => u.reduce((s, x, i) => s + x * v[i], 0);
  const at = (q) => Math.hypot(...sub(p, q)), on = (u, v, t) => u.map((x, i) => x + (v[i] - x) * t);
  const ab = sub(b, a), ac = sub(c, a), ap = sub(p, a), d1 = dot(ab, ap), d2 = dot(ac, ap);
  if (d1 <= 0 && d2 <= 0) return at(a);
  const bp = sub(p, b), d3 = dot(ab, bp), d4 = dot(ac, bp);
  if (d3 >= 0 && d4 <= d3) return at(b);
  const vc = d1 * d4 - d3 * d2;
  if (vc <= 0 && d1 >= 0 && d3 <= 0) return at(on(a, b, d1 / (d1 - d3)));
  const cp = sub(p, c), d5 = dot(ab, cp), d6 = dot(ac, cp);
  if (d6 >= 0 && d5 <= d6) return at(c);
  const vb = d5 * d2 - d1 * d6;
  if (vb <= 0 && d2 >= 0 && d6 <= 0) return at(on(a, c, d2 / (d2 - d6)));
  const va = d3 * d6 - d5 * d4;
  if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) return at(on(b, c, (d4 - d3) / (d4 - d3 + (d5 - d6))));
  const s = 1 / (va + vb + vc);
  return at(a.map((x, i) => x + ab[i] * vb * s + ac[i] * vc * s));
}

function breakFiles() {
  const dir = join(root, 'contracts/tool-breaks');
  return (existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith('.txt')).sort() : []).map((file) => {
    const b = { file, bounds: {} };
    for (const line of readFileSync(join(dir, file), 'utf8').split('\n')) {
      const [, key, value] = /^(tool|from|to|bound):\s*(.+?)\s*$/.exec(line) ?? [];
      if (key === 'bound') { const [measure, n] = value.split(/\s+/); b.bounds[measure] = Number(n); } else if (key) b[key] = value;
    }
    return b;
  });
}

async function check() {
  const { encodedInputs, fixtureInputs, paramsOf, takes } = await import('../packages/extension-host/dist/index.js');
  Object.assign(host, { encodedInputs, fixtureInputs, paramsOf });
  let last = flag('last') && { dir: flag('last'), tag: flag('last') };
  if (!last) last = lastRelease();
  if (!last) return say('BLOCKED', 'tool versions: there is no last release: no release/<version> tag and no --last; no tool was compared');
  const [before, now] = [await toolsOf(last.dir), await toolsOf(root)];
  const breaks = breakFiles();
  const changed = [...now].filter(([key, t]) => before.has(key) && before.get(key).version !== t.version);
  if (!changed.length) say('PASS', `tool versions: no job tool's version differs from ${last.tag}'s`);
  for (const [key, tool] of changed) {
    const { name } = tool;
    const old = before.get(key);
    const head = `tool versions: ${name} ${old.version} -> ${tool.version}: `;
    const fixtures = (tool.job?.qualification?.fixtures ?? []).filter((f) => { try { return takes(tool.params, paramsOf(tool.job.schema.params, f.params)); } catch { return true; } });
    const delta = tool.job?.delta ?? {};
    const rows = [], verdicts = [];
    let differ = 0;
    const cover = breaks.find((b) => b.tool === name && b.from === old.version && b.to === tool.version);
    for (const fixture of fixtures) {
      const [x, y] = [runTool(name, old, tool.job, fixture), runTool(name, tool, tool.job, fixture)];
      if (x.why || y.why) { verdicts.push(['BLOCKED', `${fixture.name}: ${x.why ?? y.why}`]); continue; }
      let any = false;
      for (const output of [...new Set([...Object.keys(x.outputs), ...Object.keys(y.outputs)])].sort()) {
        const [a, b] = [x.outputs[output], y.outputs[output]];
        if (a && b && a.equals(b)) { rows.push(`  ${fixture.name} ${output}: equal bytes`); continue; }
        any = true;
        const measure = delta[output];
        if (!measure || !a || !b) {
          rows.push(`  ${fixture.name} ${output}: unmeasured: kind ${tool.kind} registers no delta measure for ${output}`);
          verdicts.push(['INCONCLUSIVE', `${fixture.name} ${output} changed, unmeasured: kind ${tool.kind} registers no delta measure for it`]);
          continue;
        }
        let m;
        try { m = MEASURES[measure]?.(a, b) ?? { value: Infinity, text: `no such measure as ${measure}` }; } catch (e) { m = { value: Infinity, text: `unreadable: ${e.message}` }; }
        rows.push(`  ${fixture.name} ${output}: ${measure} ${m.text}`);
        const bound = cover?.bounds[measure];
        if (!cover) verdicts.push(['FAIL', `${fixture.name} ${output} changed (${measure} ${m.text}), and no reviewed break file in contracts/tool-breaks names ${name}, ${old.version} and ${tool.version}`]);
        else if (bound === undefined) verdicts.push(['FAIL', `${fixture.name} ${output} changed (${measure} ${m.text}), and ${cover.file} gives no bound for ${measure}`]);
        else if (!(m.value <= bound)) verdicts.push(['FAIL', `${fixture.name} ${output}: ${measure} ${m.text}, over ${cover.file}'s bound ${bound}`]);
      }
      differ += Number(any);
    }
    console.log(`TOOL ${name} ${old.version} -> ${tool.version} (kind ${tool.kind}): ${differ} of ${fixtures.length} changed`);
    for (const row of rows) console.log(row);
    if (!fixtures.length) verdicts.push(['BLOCKED', `kind ${tool.kind} has no qualification fixtures to rerun`]);
    for (const [verdict, why] of verdicts) say(verdict, head + why);
    if (!verdicts.length) say('PASS', `${head}${differ ? `each change within ${cover.file}'s bounds` : 'every output equal bytes'}`);
  }
}

if (process.argv[2] === 'lint') lint();
else if (process.argv[2] === 'check') await check();
else {
  console.log('FAIL tool versions: usage: tool-versions.mjs check [--root <tree>] [--last <tree>] | lint [--root <tree>]');
  process.exit(1);
}
done();
