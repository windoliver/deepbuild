import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { cpus, loadavg, tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';

const REPO = fileURLToPath(new URL('..', import.meta.url));
const CLI = join(REPO, 'packages/cli/dist/main.js');
const HOOK = join(REPO, 'target/release/deep-hook');
const ROUNDS = 20;
const CALLS = 20;
const STEP_MS = 60_000;
const SERVERS = { change: { name: 'deep-hook mcp', argv: [HOOK, 'mcp'] }, base: { name: 'deep mcp', argv: [process.execPath, CLI, 'mcp'] } };

const median = (xs) => { const s = [...xs].sort((a, b) => a - b), h = s.length / 2; return s.length % 2 ? s[Math.floor(h)] : (s[h - 1] + s[h]) / 2; };
const p95 = (xs) => { const s = [...xs].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.ceil(0.95 * s.length) - 1)]; };
const within = (promise, what) => {
  let timer;
  const late = new Promise((_, reject) => { timer = setTimeout(() => reject(Error(`${what}: nothing within ${STEP_MS / 1000} s`)), STEP_MS); });
  return Promise.race([promise, late]).finally(() => clearTimeout(timer));
};
const said = (command, ...args) => { const r = spawnSync(command, args, { encoding: 'utf8' }); return r.status === 0 ? r.stdout.trim() : ''; };

function unfit() {
  if (process.platform !== 'darwin') return `this machine runs ${process.platform}, and the reference Macs run macOS`;
  const macs = JSON.parse(readFileSync(join(REPO, 'crates/deep-show/reference-macs.json'), 'utf8'));
  const model = said('sysctl', '-n', 'hw.model');
  if (!macs.includes(model)) return `${model || 'this machine'} is not a reference Mac (${macs.join(', ')})`;
  if (!/'AC Power'/.test(said('pmset', '-g', 'batt'))) return 'the machine is not on mains power';
  if (/^\s*lowpowermode\s+1\s*$/m.test(said('pmset', '-g'))) return 'Low Power Mode is on';
  return null;
}
const loaded = () => { const load = loadavg()[0]; return load >= cpus().length ? `the one-minute load was ${load.toFixed(1)} on ${cpus().length} cores` : null; };

execFileSync('cargo', ['build', '--locked', '-q', '--release', '-p', 'deep-hook'], { cwd: REPO, stdio: 'inherit' });
const atStart = loaded();
const dir = realpathSync(mkdtempSync(join(tmpdir(), 'deep-hook-mcp-bench-')));
const worktree = join(dir, 'work');
mkdirSync(join(worktree, '.deepbuild'), { recursive: true });
writeFileSync(join(worktree, '.deepbuild', 'done.yaml'), 'checks:\n  unit: { type: command, run: "true" }\n');
mkdirSync(join(dir, '.deepbuild'), { recursive: true, mode: 0o700 });
const env = { ...Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('DEEP_') && !k.startsWith('CLAUDE') && k !== 'NODE_OPTIONS')), HOME: dir, LC_ALL: 'C' };

const started = [];
const hub = spawn(process.execPath, [CLI, 'hub', 'run'], { env, stdio: ['ignore', 'pipe', 'inherit'] });
started.push(hub);
try {
  await within(new Promise((resolve, reject) => { hub.stdout.once('data', resolve); hub.once('exit', () => reject(Error('the hub exited before it was ready'))); }), 'the hub');
  const session = randomUUID();
  const transcript = join(dir, '.claude', 'projects', 'work', `${session}.jsonl`);
  mkdirSync(join(dir, '.claude', 'projects', 'work'), { recursive: true });
  writeFileSync(transcript, '');
  let seq = BigInt(Date.now()) * 1_000_000n;
  const hook = (event, extra = {}) => {
    const request = { v: 1, agent: 'claude-code', event, seq: String(seq += 1000n), id: ulid(), matched: [], payload: { session_id: session, transcript_path: transcript, cwd: worktree, hook_event_name: event, ...extra } };
    const send = `const s=require('node:net').connect(${JSON.stringify(join(dir, '.deepbuild', 'hub.sock'))});let n=0;s.on('data',(d)=>{for(const l of String(d).split('\\n').filter(Boolean)){if(n++===0)s.write(JSON.stringify({...${JSON.stringify(request)},pid:process.pid,ppid:process.ppid})+'\\n');else if(/"(exit|error)"/.test(l)){s.destroy();process.exit(0)}}});setTimeout(()=>process.exit(1),10000);`;
    execFileSync(process.execPath, ['-e', send], { env });
  };
  hook('SessionStart', { source: 'startup' });
  hook('UserPromptSubmit', { prompt: 'what does the deploy say?' });
  hook('PreToolUse', { tool_name: 'mcp__deepbuild__deep_status', tool_input: {}, tool_use_id: `toolu_${randomUUID()}` });

  const once = async ({ name, argv }) => {
    const waiting = new Map();
    let ids = 0;
    const t0 = performance.now();
    const server = spawn(argv[0], argv.slice(1), { cwd: worktree, env, stdio: ['pipe', 'pipe', 'inherit'] });
    started.push(server);
    const exited = new Promise((resolve) => server.once('exit', resolve));
    createInterface({ input: server.stdout }).on('line', (raw) => { let m; try { m = JSON.parse(raw); } catch { return; } waiting.get(m.id)?.(m); waiting.delete(m.id); });
    const request = (method, params) => within(new Promise((resolve) => { const id = ++ids; waiting.set(id, resolve); server.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`); }), `${name}: ${method}`);
    try {
      const init = await request('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'claude-code', version: '0' } });
      const startMs = performance.now() - t0;
      if (!init.result) throw Error(`${name} refused initialize: ${JSON.stringify(init).slice(0, 500)}`);
      server.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' })}\n`);
      const calls = [];
      for (let i = 0; i < CALLS; i++) {
        const t = performance.now();
        const reply = await request('tools/call', { name: 'deep_status', arguments: {} });
        calls.push(performance.now() - t);
        if (!reply.result || reply.result.isError) throw Error(`${name}: deep_status failed: ${JSON.stringify(reply).slice(0, 500)}`);
        const bound = reply.result.structuredContent?.session;
        if (i === 0 && bound !== session) throw Error(`${name} bound to ${bound}, not the session ${session}`);
      }
      return { startMs, calls };
    } finally {
      server.stdin.end();
      server.kill('SIGTERM');
      await exited;
    }
  };

  const sides = { change: { starts: [], calls: [] }, base: { starts: [], calls: [] } };
  for (let round = 0; round <= ROUNDS; round++) {
    for (const side of round % 2 ? ['base', 'change'] : ['change', 'base']) {
      const { startMs, calls } = await once(SERVERS[side]);
      if (round) { sides[side].starts.push(startMs); sides[side].calls.push(...calls); }
    }
  }
  const startMs = { change: median(sides.change.starts), base: median(sides.base.starts) };
  const forwardedP95Ms = { change: p95(sides.change.calls), base: p95(sides.base.calls) };
  const why = unfit() ?? atStart ?? loaded();
  console.log(JSON.stringify({
    bench: 'deep-hook-mcp', servers: { change: SERVERS.change.name, base: SERVERS.base.name }, startMs, forwardedP95Ms,
    startToInitializeOfBase: why ? null : startMs.change / startMs.base,
    forwardedP95OfBase: why ? null : forwardedP95Ms.change / forwardedP95Ms.base,
    work: { starts: 2 * ROUNDS, calls: 2 * ROUNDS * CALLS },
    ...why && { status: 'INCONCLUSIVE', reason: `a reading only: ${why}` },
  }));
} finally {
  for (const child of started.reverse()) {
    if (child.exitCode !== null || child.signalCode !== null) continue;
    const exited = new Promise((resolve) => child.once('exit', resolve));
    child.kill('SIGTERM');
    await exited;
  }
  rmSync(dir, { recursive: true, force: true });
}

function ulid() {
  const crockford = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
  let out = '';
  for (let t = BigInt(Date.now()), i = 0; i < 10; i++, t >>= 5n) out = crockford[Number(t & 31n)] + out;
  for (let i = 0; i < 16; i++) out += crockford[Math.floor(Math.random() * 32)];
  return out;
}
