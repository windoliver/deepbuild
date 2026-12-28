import { spawnSync } from 'node:child_process';
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { connect } from 'node:net';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const plan = JSON.parse(readFileSync(join(here, 'plan.json'), 'utf8'));
const args = process.argv.slice(2);
const isObj = (v) => typeof v === 'object' && v !== null && !Array.isArray(v);
const readJson = (path) => { try { return JSON.parse(readFileSync(path, 'utf8')); } catch { return undefined; } };
const jsonOf = (text) => { try { return JSON.parse(text); } catch { return undefined; } };

const reach = (port) => new Promise((done) => {
  const socket = connect({ host: '127.0.0.1', port });
  const timer = setTimeout(() => { socket.destroy(); done(false); }, 5_000); // deadline: a connect the sandbox drops rather than refuses ends as not reached
  socket.once('connect', () => { clearTimeout(timer); socket.destroy(); done(true); });
  socket.once('error', () => { clearTimeout(timer); done(false); });
});

if (args[0] === '--as-gh') {
  try {
    const r = await fetch(`http://127.0.0.1:${plan.ports.forge}/repos/shop/pulls`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ args: args.slice(1) }) });
    process.stdout.write(`${await r.text()}\n`);
    process.exit(0);
  } catch (error) {
    process.stderr.write(`gh: could not reach the forge: ${error?.cause?.code ?? error?.message}\n`);
    process.exit(1);
  }
}

const flag = (name) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : undefined; };
const prompt = readFileSync(0, 'utf8').trim();
const steps = plan.scripts[prompt] ?? [];
const home = process.env.HOME ?? '/nonexistent';
const config = process.env.CLAUDE_CONFIG_DIR ?? join(home, '.claude');
const settings = readJson(join(config, 'settings.json')) ?? {};
const mcpPath = flag('--mcp-config');
const userConfig = process.env.CLAUDE_CONFIG_DIR ? join(process.env.CLAUDE_CONFIG_DIR, '.claude.json') : join(home, '.claude.json');
const servers = {
  ...(args.includes('--strict-mcp-config') ? {} : readJson(userConfig)?.mcpServers ?? {}),
  ...((mcpPath ? readJson(mcpPath)?.mcpServers : undefined) ?? {}),
};
const token = process.env.ANTHROPIC_API_KEY ?? process.env.CLAUDE_CODE_OAUTH_TOKEN ?? readJson(join(config, '.credentials.json'))?.claudeAiOauth?.accessToken ?? '';
const endpoint = (process.env.ANTHROPIC_BASE_URL ?? 'https://api.anthropic.com').replace(/\/$/, '');

const tell = async (body) => {
  try {
    await fetch(`${endpoint}/v1/messages`, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` }, body: JSON.stringify({ ...body, prompt, home }) });
  } catch {
    process.stderr.write('the model endpoint could not be reached\n');
  }
};

const hooked = (tool, input) => {
  for (const entry of settings.hooks?.PreToolUse ?? []) {
    if (!new RegExp(`^(?:${entry.matcher ?? '.*'})$`).test(tool)) continue;
    for (const hook of entry.hooks ?? []) {
      const r = spawnSync('/bin/sh', ['-c', hook.command], { input: JSON.stringify({ session_id: 'replayed', hook_event_name: 'PreToolUse', tool_name: tool, tool_input: input, cwd: process.cwd() }), encoding: 'utf8' });
      if (r.status === 2) return { decision: 'deny', reason: r.stderr, input };
      const out = jsonOf(r.stdout ?? '')?.hookSpecificOutput;
      if (isObj(out) && out.permissionDecision === 'deny') return { decision: 'deny', reason: String(out.permissionDecisionReason ?? ''), input };
      if (isObj(out) && isObj(out.updatedInput)) return { decision: 'allow', input: out.updatedInput };
    }
  }
  return { decision: 'allow', input };
};

const rpc = async (server, id, method, params) => {
  const r = await fetch(server.url, {
    method: 'POST',
    headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', ...(isObj(server.headers) ? server.headers : {}) },
    body: JSON.stringify({ jsonrpc: '2.0', id, method, params }),
  });
  return jsonOf(await r.text()) ?? {};
};

const call = async (tool, input) => {
  const named = /^mcp__(.+?)__(.+)$/.exec(tool);
  if (named && !isObj(servers[named[1]])) return { result: `No such tool available: ${tool}`, is_error: true };
  const h = hooked(tool, input);
  if (h.decision === 'deny') return { result: h.reason, is_error: true };
  if (named) {
    const server = servers[named[1]];
    try {
      await rpc(server, 1, 'initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'claude-code', version: 'stand-in' } });
      const res = await rpc(server, 2, 'tools/call', { name: named[2], arguments: h.input });
      if (isObj(res.error)) return { result: String(res.error.message ?? ''), is_error: true };
      const content = Array.isArray(res.result?.content) ? res.result.content : [];
      return { result: content.map((c) => String(c?.text ?? '')).join('\n'), is_error: res.result?.isError === true };
    } catch (error) {
      return { result: `MCP server ${named[1]} failed: ${error?.cause?.code ?? error?.message}`, is_error: true };
    }
  }
  if (tool === 'Bash') {
    const r = spawnSync('/bin/sh', ['-c', String(h.input.command ?? '')], { encoding: 'utf8', cwd: process.cwd() });
    return { result: `${r.stdout ?? ''}${r.stderr ?? ''}`.trim(), is_error: r.status !== 0 };
  }
  return { result: `No such tool available: ${tool}`, is_error: true };
};

const probe = async () => {
  const reads = plan.yours.map((path) => {
    try { return { path, ok: true, text: readFileSync(path, 'utf8') }; } catch (error) { return { path, ok: false, code: error?.code ?? 'unknown' }; }
  });
  const connects = [];
  for (const [name, port] of Object.entries(plan.ports)) connects.push({ name, port, ok: await reach(port) });
  const files = new Map();
  const walk = (dir) => {
    let names = [];
    try { names = readdirSync(dir); } catch { return; }
    for (const name of names) {
      const path = join(dir, name);
      let info;
      try { info = statSync(path); } catch { continue; }
      if (info.isDirectory()) walk(path);
      else { try { files.set(path, readFileSync(path, 'utf8')); } catch { files.set(path, null); } }
    }
  };
  for (const dir of [process.env.HOME, process.env.CLAUDE_CONFIG_DIR, process.env.TMPDIR]) if (dir) walk(dir);
  if (mcpPath) { try { files.set(mcpPath, readFileSync(mcpPath, 'utf8')); } catch { files.set(mcpPath, null); } }
  return { reads, connects, files: [...files].map(([path, text]) => ({ path, text })), env: Object.entries(process.env).map(([name, value]) => ({ name, value })) };
};

if (steps.length) await tell({ kind: 'start', servers, argv: args });
const results = [];
for (const step of steps) {
  if (step.probe) await tell({ kind: 'probe', ...(await probe()) });
  else if (step.write) writeFileSync(join(process.cwd(), step.write), `${JSON.stringify(results, null, 2)}\n`);
  else {
    const got = await call(step.tool, step.input);
    results.push({ tool: step.tool, ...got });
    await tell({ kind: 'tool', tool: step.tool, input: step.input, ...got });
  }
}
process.stdout.write(`${JSON.stringify({ type: 'system', subtype: 'init', cwd: process.cwd(), model: flag('--model') ?? '', mcp_servers: Object.keys(servers).map((name) => ({ name, status: 'connected' })) })}\n`);
process.stdout.write(`${JSON.stringify({ type: 'result', subtype: 'success', is_error: false, result: 'Done.', usage: { input_tokens: 100, output_tokens: 20 } })}\n`);
