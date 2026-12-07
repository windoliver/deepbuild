import { spawn, spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const NODE = process.execPath;
const CLI = '/opt/deepbuild/packages/cli/dist/main.js';
const work = '/work';
const home = join(work, 'home');
const proj = join(work, 'proj');
for (const d of [home, proj]) mkdirSync(d, { recursive: true });
writeFileSync(join(work, 'confirm'), 'confirmed\n');
const env = { PATH: `${'/opt/deepbuild/runtime/bin'}:/usr/bin:/bin`, HOME: home, XDG_CONFIG_HOME: join(home, '.config'), LC_ALL: 'C', DEEP_HUB_TEST_CONFIRM: join(work, 'confirm') };

const hub = spawn(NODE, [CLI, 'hub', 'run'], { cwd: '/opt/deepbuild', env, stdio: ['ignore', 'pipe', 'pipe'] });
let hubErr = '';
hub.stderr.setEncoding('utf8').on('data', (d) => { hubErr = (hubErr + d).slice(-6000); });
const ready = await new Promise((resolve) => {
  let out = '';
  hub.stdout.setEncoding('utf8').on('data', (d) => { out += d; if (out.includes('\n')) resolve(out.split('\n')[0]); });
  hub.on('exit', (c) => resolve(`exit ${c}`));
});
console.log('hub:', ready);
if (!ready.includes('"ready":true')) { console.log(hubErr); process.exit(1); }

const run = (args) => spawnSync(NODE, [CLI, ...args], { cwd: proj, env, encoding: 'utf8', timeout: 1_800_000 });
const installed = run(['install', '/opt/deepbuild/packages/jobs/asset-tools']);
console.log('install:', installed.status, installed.stderr.slice(-800));
if (installed.status !== 0) process.exit(1);

const mcp = spawn(NODE, [CLI, 'mcp'], { cwd: proj, env, stdio: ['pipe', 'pipe', 'ignore'] });
let id = 0;
let buf = '';
const waiting = new Map();
mcp.stdout.setEncoding('utf8').on('data', (d) => {
  buf += d;
  let i;
  while ((i = buf.indexOf('\n')) >= 0) {
    const line = buf.slice(0, i);
    buf = buf.slice(i + 1);
    try { const m = JSON.parse(line); waiting.get(m.id)?.(m); } catch {}
  }
});
const request = (method, params) => new Promise((resolve) => { const n = ++id; waiting.set(n, resolve); mcp.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id: n, method, params })}\n`); });
await request('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'linux-x64-hub', version: '0' } });
mcp.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized', params: {} })}\n`);
const job = async (args) => {
  const r = await request('tools/call', { name: 'deep_job', arguments: args });
  const text = r.result?.content?.find((c) => c.type === 'text')?.text ?? JSON.stringify(r.error ?? r.result);
  return r.result?.structuredContent ?? JSON.parse(text);
};

const listed = await job({ op: 'list' });
const nav = listed.kinds.find((k) => k.kind === 'navigate');
console.log('navigate tools:', JSON.stringify(nav?.tools?.map((t) => t.tool)));
for (const name of readdirSync('/proof').filter((f) => f.endsWith('.params.json')).map((f) => f.slice(0, -'.params.json'.length))) {
  const params = readFileSync(`/proof/${name}.params.json`, 'utf8').trim();
  const o = await job({ op: 'run', kind: 'navigate', tool: nav.tools[0].tool, params, inputs: [{ name: 'from', path: `/proof/${name}.from.json` }] });
  console.log(name, o.status, JSON.stringify(o.outputs ?? o).slice(0, 400));
}
mcp.stdin.end();
const exported = run(['job', 'export', '/out/export']);
console.log('export:', exported.status, exported.stdout.slice(-600), exported.stderr.slice(-600));
hub.kill('SIGTERM');
process.exit(exported.status ?? 1);
