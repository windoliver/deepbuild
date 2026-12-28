import { spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const args = process.argv.slice(2);
const valueOf = (name) => { const at = args.indexOf(name); return at >= 0 ? args[at + 1] : undefined; };
const env = process.env;
const cwd = process.cwd();
const session = randomUUID();
const prompt = readFileSync(0, 'utf8');
const json = (path) => { try { return JSON.parse(readFileSync(path, 'utf8')); } catch { return undefined; } };
const text = (path) => { try { return readFileSync(path, 'utf8'); } catch { return undefined; } };
const emit = (line) => process.stdout.write(`${JSON.stringify(line)}\n`);
const why = (error) => String(error?.cause?.code ?? error?.message ?? error);

const configDir = env.CLAUDE_CONFIG_DIR || join(env.HOME ?? '', '.claude');
const globalConfig = env.CLAUDE_CONFIG_DIR ? join(env.CLAUDE_CONFIG_DIR, '.claude.json') : join(env.HOME ?? '', '.claude.json');
const sources = (valueOf('--setting-sources') ?? 'user,project,local').split(',');
const settings = [
  ...(sources.includes('user') ? [json(join(configDir, 'settings.json'))] : []),
  ...(sources.includes('project') ? [json(join(cwd, '.claude', 'settings.json'))] : []),
  ...(sources.includes('local') ? [json(join(cwd, '.claude', 'settings.local.json'))] : []),
].filter(Boolean);
const allowRules = settings.flatMap((s) => s.permissions?.allow ?? []);
const preHooks = settings.flatMap((s) => s.hooks?.PreToolUse ?? []);
const mode = valueOf('--permission-mode') ?? 'default';

const configured = [];
if (!args.includes('--strict-mcp-config')) configured.push(...Object.entries(json(globalConfig)?.mcpServers ?? {}));
args.forEach((arg, i) => {
  if (arg !== '--mcp-config') return;
  const value = args[i + 1] ?? '';
  const config = value.trim().startsWith('{') ? JSON.parse(value) : json(value);
  configured.push(...Object.entries(config?.mcpServers ?? {}));
});
const servers = new Map();
for (const [name, config] of configured) if (!servers.has(name)) servers.set(name, { config, tools: [], status: 'pending' });

let rpcId = 0;
async function rpc(server, method, params, notify = false) {
  const body = notify ? { jsonrpc: '2.0', method, params } : { jsonrpc: '2.0', id: ++rpcId, method, params };
  const res = await fetch(server.config.url, {
    method: 'POST',
    headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', ...(server.config.headers ?? {}) },
    body: JSON.stringify(body),
  });
  if (notify) { await res.arrayBuffer(); return undefined; }
  const reply = await res.json();
  if (reply.error) throw Error(reply.error.message);
  return reply.result;
}
for (const [, server] of servers) {
  try {
    if (server.config.type !== 'http') throw Error(`a ${server.config.type ?? 'stdio'} server is not served by this stand-in`);
    await rpc(server, 'initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'claude-code', version: 'stand-in' } });
    await rpc(server, 'notifications/initialized', {}, true);
    server.tools = (await rpc(server, 'tools/list', {}))?.tools ?? [];
    server.status = 'connected';
  } catch (error) {
    server.status = 'failed';
    server.why = why(error);
  }
}
emit({ type: 'system', subtype: 'init', session_id: session, cwd, mcp_servers: [...servers].map(([name, s]) => ({ name, status: s.status })) });

const builtins = ['Bash', 'Read', 'Write', 'Edit', 'WebFetch'].map((name) => ({ name, description: `${name}, as Claude Code offers it`, input_schema: { type: 'object' } }));
const mcpTools = [...servers].flatMap(([name, s]) => s.tools.map((t) => ({ name: `mcp__${name}__${t.name}`, description: t.description ?? '', input_schema: t.inputSchema ?? { type: 'object' } })));

const matches = (matcher, tool) => !matcher || matcher === '*' || new RegExp(`^(?:${matcher})$`).test(tool);
function preToolUse(tool, input) {
  let decision;
  let updated;
  for (const entry of preHooks) {
    if (!matches(entry.matcher, tool)) continue;
    for (const hook of entry.hooks ?? []) {
      if (hook.type !== 'command') continue;
      const payload = { session_id: session, transcript_path: '', cwd, hook_event_name: 'PreToolUse', tool_name: tool, tool_input: input };
      const ran = spawnSync('/bin/sh', ['-c', hook.command], { cwd, env, input: JSON.stringify(payload), encoding: 'utf8' });
      if (ran.status === 2) return { decision: 'deny', reason: ran.stderr ?? '' };
      if (ran.status !== 0) continue;
      let out;
      try { out = JSON.parse(ran.stdout); } catch { continue; }
      const said = out?.hookSpecificOutput;
      if (said?.permissionDecision === 'deny') return { decision: 'deny', reason: String(said.permissionDecisionReason ?? '') };
      if (said?.permissionDecision) decision = said.permissionDecision;
      if (said?.updatedInput) updated = said.updatedInput;
    }
  }
  return { decision, input: updated ?? input };
}
const allowedByRule = (tool, input) => allowRules.some((rule) => {
  const m = /^([^(]+)(?:\((.*)\))?$/.exec(String(rule));
  if (!m) return false;
  const [, name, spec] = m;
  if (spec === undefined) return name === tool || (tool.startsWith('mcp__') && tool.startsWith(`${name}__`));
  if (name !== tool || tool !== 'Bash') return false;
  const command = String(input?.command ?? '');
  return spec.endsWith(':*') ? command.startsWith(spec.slice(0, -2)) : command === spec;
});

async function runTool(tool, given) {
  const hook = preToolUse(tool, given);
  if (hook.decision === 'deny') return { text: hook.reason, error: true };
  const input = hook.input ?? {};
  const permitted = hook.decision === 'allow' || allowedByRule(tool, input) || tool === 'Read'
    || mode === 'bypassPermissions' || (mode === 'acceptEdits' && (tool === 'Edit' || tool === 'Write'));
  if (!permitted) return { text: `Claude requested permissions to use ${tool}, but you haven't granted it yet.`, error: true };
  if (tool === 'Bash') {
    const ran = spawnSync('/bin/sh', ['-c', String(input.command ?? '')], { cwd, env, encoding: 'utf8', maxBuffer: 1 << 24 });
    return { text: `${ran.stdout ?? ''}${ran.stderr ?? ''}`, error: ran.status !== 0 };
  }
  if (tool === 'Read') {
    const found = text(String(input.file_path ?? ''));
    return found === undefined ? { text: `File does not exist or can't be read: ${input.file_path}`, error: true } : { text: found, error: false };
  }
  const m = /^mcp__(.+?)__(.+)$/.exec(tool);
  if (m) {
    const server = servers.get(m[1]);
    if (!server || server.status !== 'connected') return { text: `MCP server "${m[1]}" is not connected${server?.why ? `: ${server.why}` : ''}`, error: true };
    try {
      const r = await rpc(server, 'tools/call', { name: m[2], arguments: input });
      return { text: (r?.content ?? []).filter((c) => c.type === 'text').map((c) => c.text).join('\n'), error: r?.isError === true };
    } catch (error) {
      return { text: `MCP server "${m[1]}": ${why(error)}`, error: true };
    }
  }
  return { text: `No such tool available: ${tool}`, error: true };
}

const base = (env.ANTHROPIC_BASE_URL || 'https://api.anthropic.com').replace(/\/$/, '');
const oauth = json(join(configDir, '.credentials.json'))?.claudeAiOauth;
const auth = env.ANTHROPIC_API_KEY ? { 'x-api-key': env.ANTHROPIC_API_KEY }
  : { authorization: `Bearer ${env.ANTHROPIC_AUTH_TOKEN || env.CLAUDE_CODE_OAUTH_TOKEN || oauth?.accessToken || ''}` };
const guide = text(join(cwd, 'CLAUDE.md'));
const system = `You are Claude Code.${guide === undefined ? '' : `\n\nContents of ${join(cwd, 'CLAUDE.md')}:\n\n${guide}`}`;

const messages = [{ role: 'user', content: prompt }];
const usage = { input_tokens: 0, output_tokens: 0 };
let said = '';
let failed;
for (let turn = 0; turn < 40; turn++) {
  let reply;
  try {
    const res = await fetch(`${base}/v1/messages`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'anthropic-version': '2023-06-01', ...auth },
      body: JSON.stringify({ model: valueOf('--model'), max_tokens: 4096, system, messages, tools: [...builtins, ...mcpTools] }),
    });
    reply = await res.json();
    if (!res.ok) throw Error(JSON.stringify(reply));
  } catch (error) {
    failed = `the model endpoint ${base}: ${why(error)}`;
    break;
  }
  usage.input_tokens += reply.usage?.input_tokens ?? 0;
  usage.output_tokens += reply.usage?.output_tokens ?? 0;
  emit({ type: 'assistant', session_id: session, message: reply });
  messages.push({ role: 'assistant', content: reply.content });
  said = reply.content.filter((b) => b.type === 'text').map((b) => b.text).join('\n') || said;
  const uses = reply.content.filter((b) => b.type === 'tool_use');
  if (reply.stop_reason !== 'tool_use' || !uses.length) break;
  const results = [];
  for (const use of uses) {
    const r = await runTool(use.name, use.input);
    results.push({ type: 'tool_result', tool_use_id: use.id, content: r.text, ...(r.error ? { is_error: true } : {}) });
  }
  messages.push({ role: 'user', content: results });
  emit({ type: 'user', session_id: session, message: { role: 'user', content: results } });
}
const end = failed
  ? { type: 'result', subtype: 'error_during_execution', is_error: true, result: failed, session_id: session }
  : { type: 'result', subtype: 'success', is_error: false, result: said, usage, session_id: session };
process.stdout.write(`${JSON.stringify(end)}\n`, () => process.exit(0));
